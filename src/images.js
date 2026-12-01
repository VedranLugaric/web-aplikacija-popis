import { useEffect, useState } from 'react'
import { IMAGE_BUCKET, supabase } from './supabase.js'

// Slike su u privatnom bucketu – prikazuju se preko privremenih potpisanih poveznica (1 h)
const cache = new Map()
const TTL = 3600

function cached(path) {
  const hit = path && cache.get(path)
  return hit && hit.expires > Date.now() ? hit.url : null
}

export function useImageUrl(path) {
  const [url, setUrl] = useState(() => cached(path))

  useEffect(() => {
    if (!path) return setUrl(null)
    const hit = cached(path)
    if (hit) return setUrl(hit)
    let alive = true
    supabase.storage.from(IMAGE_BUCKET).createSignedUrl(path, TTL).then(({ data }) => {
      if (!data) return
      cache.set(path, { url: data.signedUrl, expires: Date.now() + (TTL - 60) * 1000 })
      if (alive) setUrl(data.signedUrl)
    })
    return () => { alive = false }
  }, [path])

  return url
}

export async function removeImages(paths) {
  const list = paths.filter(Boolean)
  if (list.length) await supabase.storage.from(IMAGE_BUCKET).remove(list)
}

// Slike stavki koje je baza obrisala sama (npr. kupljeno prije ponoći) – makni ih iz spremišta
export async function cleanOrphanImages(groupId) {
  const { data } = await supabase.from('orphan_images').select('path').eq('group_id', groupId)
  if (!data?.length) return
  const paths = data.map((r) => r.path)
  const { error } = await supabase.storage.from(IMAGE_BUCKET).remove(paths)
  if (!error) await supabase.from('orphan_images').delete().in('path', paths)
}

// Trajno obriši grupu (ili osobni popis) zajedno sa svim slikama – samo vlasnik
export async function removeGroup(groupId) {
  const bucket = supabase.storage.from(IMAGE_BUCKET)
  const { data: files } = await bucket.list(groupId, { limit: 1000 })
  if (files?.length) await bucket.remove(files.map((f) => `${groupId}/${f.name}`))
  const { error } = await supabase.from('groups').delete().eq('id', groupId)
  return error
}
