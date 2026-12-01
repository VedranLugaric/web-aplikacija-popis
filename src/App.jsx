import { useCallback, useEffect, useRef, useState } from 'react'
import Auth, { NewPassword } from './Auth.jsx'
import Groups from './Groups.jsx'
import GroupView from './GroupView.jsx'
import ListView from './ListView.jsx'
import * as nav from './nav.js'
import { MEMBERS_EVENT, errorText, supabase } from './supabase.js'

const INVITE_KEY = 'popis:pozivnica'
const GROUP_KEY = 'popis:grupa'
const LIST_KEY = 'popis:popis'
const PERSONAL_KEY = 'popis:osobni'

// Poveznica za poziv: ...?pozivnica=KOD – kod se pamti dok se korisnik ne prijavi
;(function readInviteFromUrl() {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('pozivnica')
  if (!code) return
  localStorage.setItem(INVITE_KEY, code)
  params.delete('pozivnica')
  const rest = params.toString()
  window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash)
})()

// Povijest pri otvaranju: početna → (zapamćena grupa) → (zapamćeni popis);
// osobni popis je odmah ispod početne
;(function initHistory() {
  const g = localStorage.getItem(GROUP_KEY)
  const l = localStorage.getItem(LIST_KEY)
  const p = localStorage.getItem(PERSONAL_KEY) === '1'
  nav.replace({ depth: 0 })
  if (p && g && l) return nav.push({ g, l, p: true })
  if (g) nav.push({ g })
  if (g && l) nav.push({ g, l })
})()

export default function App() {
  const [session, setSession] = useState(undefined) // undefined = još se učitava
  const [recovery, setRecovery] = useState(false)
  const [groupId, setGroupId] = useState(() => localStorage.getItem(GROUP_KEY))
  const [notice, setNotice] = useState('')
  const [listId, setListId] = useState(() => localStorage.getItem(LIST_KEY))
  const [personal, setPersonal] = useState(() => localStorage.getItem(PERSONAL_KEY) === '1')
  const [homeKey, setHomeKey] = useState(0) // promjena = početni ekran ponovno učita grupe i popise
  const groupRef = useRef(groupId)
  // Prijelaz među ekranima: dublje (grupa, popis) ulazi zdesna, natrag ulazi slijeva
  const screenKey = !session ? 'auth' : groupId && listId ? `l:${groupId}:${listId}` : groupId ? `g:${groupId}` : `h:${homeKey}`
  const level = !session ? 0 : groupId && listId ? 2 : groupId ? 1 : 0
  const nav_ = useRef({ key: screenKey, level, dir: '' })
  if (nav_.current.key !== screenKey) {
    nav_.current = { key: screenKey, level, dir: level >= nav_.current.level ? 'fwd' : 'back' }
  }
  groupRef.current = groupId
  // Natrag preko povijesti; ako povijest nema taj korak, samo promijeni ekran
  const closeGroup = useCallback(() => {
    if (!nav.goTo(0)) { setGroupId(null); setListId(null); setPersonal(false) }
  }, [])
  const closeList = useCallback(() => {
    if (personal) return closeGroup()
    if (!nav.goTo(1)) setListId(null)
  }, [personal, closeGroup])
  const openGroup = useCallback((id) => {
    setGroupId(id)
    setListId(null)
    setPersonal(false)
    nav.push({ g: id })
  }, [])
  const openPersonalList = useCallback((g, l) => {
    setGroupId(g)
    setListId(l)
    setPersonal(true)
    nav.push({ g, l, p: true })
  }, [])
  // Osobni popis premješten u grupu: početna → grupa → popis
  const movedToGroup = useCallback((g, l) => {
    const go = () => {
      setGroupId(g)
      setListId(l)
      setPersonal(false)
      nav.push({ g })
      nav.push({ g, l })
    }
    if (nav.goTo(0)) nav.whenSettled(go)
    else go()
  }, [])
  const openList = useCallback((id) => {
    setListId(id)
    nav.push({ g: groupId, l: id })
  }, [groupId])

  // Gumb "natrag" (ili naprijed) u pregledniku
  useEffect(() => {
    const onPop = () => {
      const st = window.history.state ?? {}
      setGroupId(st.g ?? null)
      setListId(st.l ?? null)
      setPersonal(!!st.p)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_OUT') {
        setGroupId(null)
        setListId(null)
        setPersonal(false)
        nav.replace({ depth: 0 })
      }
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (groupId) localStorage.setItem(GROUP_KEY, groupId)
    else localStorage.removeItem(GROUP_KEY)
  }, [groupId])

  useEffect(() => {
    if (personal) localStorage.setItem(PERSONAL_KEY, '1')
    else localStorage.removeItem(PERSONAL_KEY)
  }, [personal])

  useEffect(() => {
    if (listId) localStorage.setItem(LIST_KEY, listId)
    else localStorage.removeItem(LIST_KEY)
  }, [listId])

  // Nakon prijave iskoristi spremljenu pozivnicu
  const userId = session?.user?.id
  useEffect(() => {
    if (!userId) return
    const code = localStorage.getItem(INVITE_KEY)
    if (!code) return
    localStorage.removeItem(INVITE_KEY)
    ;(async () => {
      const { data: gid, error } = await supabase.rpc('join_group', { code })
      if (error) return setNotice(errorText(error))
      const { data: g } = await supabase.from('groups').select('kind, lists(id)').eq('id', gid).single()
      if (g?.kind === 'personal' && g.lists[0]) {
        openPersonalList(gid, g.lists[0].id)
        setNotice('Popis je podijeljen s vama.')
      } else {
        openGroup(gid)
        setNotice('Pridružili ste se grupi.')
      }
    })()
  }, [userId, openGroup, openPersonalList])

  // Kad me netko ukloni iz grupe ili osobnog popisa, baza mi to javi na privatni
  // kanal – odmah zatvori tu grupu i osvježi početni ekran, bez osvježavanja stranice
  useEffect(() => {
    if (!userId) return
    const channel = supabase
      .channel(`user:${userId}`, { config: { private: true } })
      .on('broadcast', { event: 'members-changed' }, ({ payload }) => {
        window.dispatchEvent(new CustomEvent(MEMBERS_EVENT, { detail: payload?.group_id }))
      })
      .on('broadcast', { event: 'removed' }, ({ payload }) => {
        if (!payload || payload.by === userId) return // sam sam izašao ili obrisao
        const text = !payload.name
          ? 'Grupa više ne postoji.'
          : payload.kind === 'personal'
            ? `Vlasnik vam je maknuo pristup popisu "${payload.name}".`
            : `Uklonjeni ste iz grupe "${payload.name}".`
        setNotice(text)
        if (groupRef.current === payload.group_id) {
          if (!nav.goTo(0)) { setGroupId(null); setListId(null); setPersonal(false) }
        }
        setHomeKey((k) => k + 1)
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [userId])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(t)
  }, [notice])

  let screen
  if (session === undefined) screen = <div className="loading">Učitavanje…</div>
  else if (recovery) screen = <NewPassword onDone={() => { setRecovery(false); setNotice('Lozinka je promijenjena.') }} />
  else if (!session) screen = <Auth hasInvite={!!localStorage.getItem(INVITE_KEY)} />
  else if (groupId && listId) screen = <ListView key={`${groupId}:${listId}`} groupId={groupId} listId={listId} personal={personal} user={session.user} onBack={closeList} onMoved={movedToGroup} onNotice={setNotice} />
  else if (groupId) screen = <GroupView key={groupId} groupId={groupId} user={session.user} onBack={closeGroup} onOpenList={openList} onNotice={setNotice} />
  else screen = <Groups key={homeKey} user={session.user} onOpen={openGroup} onOpenList={openPersonalList} onMoved={movedToGroup} onNotice={setNotice} />

  return (
    <div className="app">
      <div key={screenKey} className={`screen ${nav_.current.dir}`}>{screen}</div>
      {notice && <div className="toast" onClick={() => setNotice('')}>{notice}</div>}
    </div>
  )
}
