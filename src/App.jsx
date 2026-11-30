import { useCallback, useEffect, useState } from 'react'
import Auth, { NewPassword } from './Auth.jsx'
import Groups from './Groups.jsx'
import GroupView from './GroupView.jsx'
import ListView from './ListView.jsx'
import * as nav from './nav.js'
import { errorText, supabase } from './supabase.js'

const INVITE_KEY = 'popis:pozivnica'
const GROUP_KEY = 'popis:grupa'
const LIST_KEY = 'popis:popis'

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

// Povijest pri otvaranju: grupe → (zapamćena grupa) → (zapamćeni popis)
;(function initHistory() {
  const g = localStorage.getItem(GROUP_KEY)
  const l = localStorage.getItem(LIST_KEY)
  nav.replace({ depth: 0 })
  if (g) nav.push({ g })
  if (g && l) nav.push({ g, l })
})()

export default function App() {
  const [session, setSession] = useState(undefined) // undefined = još se učitava
  const [recovery, setRecovery] = useState(false)
  const [groupId, setGroupId] = useState(() => localStorage.getItem(GROUP_KEY))
  const [notice, setNotice] = useState('')
  const [listId, setListId] = useState(() => localStorage.getItem(LIST_KEY))
  // Natrag preko povijesti; ako povijest nema taj korak, samo promijeni ekran
  const closeGroup = useCallback(() => {
    if (!nav.goTo(0)) { setGroupId(null); setListId(null) }
  }, [])
  const closeList = useCallback(() => {
    if (!nav.goTo(1)) setListId(null)
  }, [])
  const openGroup = useCallback((id) => {
    setGroupId(id)
    setListId(null)
    nav.push({ g: id })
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
    supabase.rpc('join_group', { code }).then(({ data, error }) => {
      if (error) setNotice(errorText(error))
      else {
        openGroup(data)
        setNotice('Pridružili ste se grupi.')
      }
    })
  }, [userId, openGroup])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(t)
  }, [notice])

  let screen
  if (session === undefined) screen = <div className="loading">Učitavanje…</div>
  else if (recovery) screen = <NewPassword onDone={() => { setRecovery(false); setNotice('Lozinka je promijenjena.') }} />
  else if (!session) screen = <Auth hasInvite={!!localStorage.getItem(INVITE_KEY)} />
  else if (groupId && listId) screen = <ListView key={listId} groupId={groupId} listId={listId} user={session.user} onBack={closeList} onNotice={setNotice} />
  else if (groupId) screen = <GroupView key={groupId} groupId={groupId} user={session.user} onBack={closeGroup} onOpenList={openList} onNotice={setNotice} />
  else screen = <Groups user={session.user} onOpen={openGroup} onNotice={setNotice} />

  return (
    <div className="app">
      {screen}
      {notice && <div className="toast" onClick={() => setNotice('')}>{notice}</div>}
    </div>
  )
}
