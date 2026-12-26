// MeeBuilds account page: the same Firebase project as MeeBI and MeeForms, so one Google sign-in and one profile (users/{uid}) everywhere.
// This is its own page, served without the cross-origin isolation headers the editor needs, because Firebase's Google sign-in
// popup stops working under them. The editor never loads Firebase: this page leaves a small name/picture hint in localStorage.
// Config values identify the Firebase project and are public by design; Firebase rules and sign-in protect the data.
import { initializeApp } from 'firebase/app'
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut, updateProfile, type User } from 'firebase/auth'
import { doc, getFirestore, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { MEE_APPS } from './apps'
import { isBanned, signInMessage, type Profile } from './account-lib'

const app = initializeApp({
  apiKey: 'AIzaSyAYeRywXAaFFZSoK5vzqCne5L1n3x6U-E0', authDomain: 'meeket-in.firebaseapp.com', databaseURL: 'https://meeket-in-default-rtdb.firebaseio.com',
  projectId: 'meeket-in', storageBucket: 'meeket-in.firebasestorage.app', messagingSenderId: '308875272962',
  appId: '1:308875272962:web:54a4f311c8f789cd84d81b',
})
const auth = getAuth(app), db = getFirestore(app)
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const HINT = 'meegroup-hint'
// remember the page the person came from, so one tap on Sign in and one on Google ends back where they were
try { const r = new URL(document.referrer); if (r.origin === location.origin && !/^\/account/.test(r.pathname)) sessionStorage.setItem('meebg-return', r.pathname + r.search) } catch { /* no referrer */ }
const show = (which: 'out' | 'in' | 'load') => { for (const id of ['out', 'in', 'load']) $(id).hidden = id !== which; $('title').hidden = $('lead').hidden = which === 'in' }
const say = (t: string, err = false) => { const m = $('msg'); m.hidden = !t; m.textContent = t; m.classList.toggle('err', err) }
const hint = (u: User | null, name = '') => { try { if (u) localStorage.setItem(HINT, JSON.stringify({ name: name || u.displayName || u.email?.split('@')[0] || '', picture: u.photoURL })); else localStorage.removeItem(HINT) } catch { /* storage blocked */ } }

$('apps').innerHTML = MEE_APPS.map((a) => a.live ? `<li><a href="${a.url}" rel="noopener">${a.name}<small>${a.blurb}${a.current ? ' (this app)' : ''}</small></a></li>` : `<li><span>${a.name}<small>${a.blurb}</small></span></li>`).join('')

let stopProfile: (() => void) | null = null
let editing = false // while a field has focus, an update from another app must not overwrite what is being typed
const fill = (u: User, p: Profile | null) => {
  const name = p?.displayName?.trim() || u.displayName || u.email?.split('@')[0] || ''
  hint(u, name)
  $('nm').textContent = name; $('em').textContent = u.email ?? p?.email ?? ''
  const pic = $<HTMLImageElement>('pic'); pic.hidden = !u.photoURL; if (u.photoURL) pic.src = u.photoURL; $('ini').textContent = (name.trim()[0] ?? '?').toUpperCase()
  if (editing) return
  $<HTMLInputElement>('fName').value = name; $<HTMLInputElement>('fPhone').value = p?.phone ?? ''; $<HTMLInputElement>('fOrg').value = p?.organization ?? ''; $<HTMLInputElement>('fJob').value = p?.jobTitle ?? ''
}
document.querySelectorAll('#form input').forEach((i) => { i.addEventListener('focus', () => { editing = true }); i.addEventListener('blur', () => { editing = false }) })

// Follows users/{uid} live: an edit or a ban made in any other MeeBuilds Application shows here at once, and an edit made here is read by them the same way.
// Firestore retries a dropped connection by itself; if the listener itself fails (rules, token, long outage) it is started again with a growing pause,
// and at once when the browser comes back online.
let retry = 0, retryTimer: ReturnType<typeof setTimeout> | undefined
function showUser(u: User) {
  stopProfile?.(); clearTimeout(retryTimer); show('load')
  const again = () => { stopProfile?.(); clearTimeout(retryTimer); retryTimer = setTimeout(() => { if (auth.currentUser?.uid === u.uid) showUser(u) }, Math.min(30000, 2000 * 2 ** retry++)) }
  addEventListener('online', () => { if (auth.currentUser?.uid === u.uid) { retry = 0; showUser(u) } }, { once: true })
  stopProfile = onSnapshot(doc(db, 'users', u.uid), (s) => {
    retry = 0
    const p = s.exists() ? (s.data() as Profile) : null
    if (isBanned(p)) { stopProfile?.(); void signOut(auth); hint(null); say('Your account has been banned from MeeBuilds due to a violation.', true); show('out'); return }
    fill(u, p); show('in')
  }, () => { say('Your shared profile could not be reached, so only your Google details show. Trying again automatically.'); fill(u, null); show('in'); again() })
}

onAuthStateChanged(auth, (u) => { if (u) showUser(u); else { stopProfile?.(); hint(null); show('out') } })
setTimeout(() => { if (!$('load').hidden) { say("Couldn't reach MeeBuilds. Check your connection and reload.", true); show('out') } }, 12000)

$('signin').onclick = async () => {
  say(''); const b = $<HTMLButtonElement>('signin'); b.disabled = true
  try { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await signInWithPopup(auth, p); location.href = sessionStorage.getItem('meebg-return') || '/' } catch (e) { const m = signInMessage(e); if (m) say(m, true) } finally { b.disabled = false }
}
$('signout').onclick = async () => { await signOut(auth); hint(null); say('You are signed out.') }
$('form').onsubmit = async (e) => {
  e.preventDefault(); const u = auth.currentUser; if (!u) return
  const v = (id: string) => $<HTMLInputElement>(id).value.trim()
  try {
    await setDoc(doc(db, 'users', u.uid), { displayName: v('fName'), email: u.email, phone: v('fPhone'), organization: v('fOrg'), jobTitle: v('fJob'), updatedBy: 'meebg', updatedAt: serverTimestamp() }, { merge: true })
    if (v('fName') && v('fName') !== u.displayName) await updateProfile(u, { displayName: v('fName') })
    hint(u, v('fName')); $('nm').textContent = v('fName'); say('Saved. Your other MeeBuilds Applications will show these details too.'); const sv = $('save'); sv.classList.add('ok'); sv.textContent = 'Saved'; setTimeout(() => { sv.classList.remove('ok'); sv.textContent = 'Save details' }, 1600)
  } catch { say("Couldn't save your details. Check your connection and try again.", true) }
}
