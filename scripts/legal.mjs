// Privacy policy and terms, written from what the code actually does. Every claim below was checked against src/ (main.ts, birefnet.ts, account.ts).
// Facts only the owner can supply (company details, governing law, a contact address) are NOT invented: see OWNER_TO_FILL in README.
import { SITE, esc, appLinks } from './seo-lib.mjs'

const LINKEDIN = 'https://linkedin.com/in/meeketank'
const EMAIL = 'meebg@meeket.in'
const SITE_OWNER = 'https://meeket.in'
export const LEGAL = [
  {
    slug: 'privacy', title: 'Privacy Policy | MeeBG', desc: 'What MeeBG does and does not do with your photos and your optional MeeBuilds account.', h1: 'Privacy Policy',
    sections: [
      ['Your photos stay on your device', 'MeeBG removes backgrounds inside your browser. The photos you choose, the cutouts, the backgrounds you add and the files you download are never uploaded to MeeBG or to anyone else. We cannot see them.'],
      ['What is stored in your browser', 'MeeBG keeps three small things on your device: your light or dark theme choice, your pinned colours, and, only if you sign in, your name and picture so the buttons can greet you. MeeBG also keeps its own app files, including the cutout model, in your browser cache so it can open and work with no connection after your first visit. If you try the experimental Max detail model, its model file is saved in your browser storage too. You can clear all of this from your browser settings. MeeBG shows no ads. Google Analytics sets its own cookies (see below).'],
      ['The optional MeeBuilds account', 'You never need an account to use MeeBG. If you choose to sign in, you sign in with Google through Firebase, which is run by Google. MeeBuilds is one account shared by MeeBI, MeeForms, MeeSite, MeeCut, MeePDF and MeeBG. Signing in gives us your Google name, email address and profile picture. You can also add a phone number, organisation and job title. These details are stored in the MeeBuilds profile (a Firestore record keyed to your account), and every MeeBuilds Application you sign in to can read and update it. Only you can read or edit your own record. A MeeBuilds account that has been banned for a violation is signed out of the apps.'],
      ['Analytics', 'MeeBG uses Google Analytics to count visits and see which pages and devices are used, so we can improve the site. It records standard page-view details such as pages visited, approximate location, browser and device type, and stores cookies in your browser. It never receives your photos, cutouts or files. Analytics is not loaded if your browser sends Do Not Track, and you can block it with your browser settings or an extension; MeeBG works the same without it.'],
      ['Third parties', 'Google provides sign-in, the database for the MeeBuilds account, and Analytics. Our hosting provider, Vercel, delivers the website and may log standard request details such as your IP address and browser type. If you turn on the experimental Max detail model, your browser downloads it from Hugging Face, which can see that download (your IP address and the file requested), but never your photo. Pages and links to other MeeBuilds Applications are separate sites with their own policies.'],
      ['Your choices and deleting your data', 'Sign out on the account page at any time. You can edit or clear the optional profile details there. To delete the whole MeeBuilds account and its profile, use the delete option in MeeForms. Clearing your browser storage removes everything MeeBG keeps on your device.'],
      ['Children', 'MeeBG is not aimed at children under 13 and we do not knowingly collect their details.'],
      ['Changes and contact', `If this policy changes, the date above changes. Questions can be sent to Meeket Tank at ${EMAIL}, on the website ${SITE_OWNER}, or through LinkedIn: ${LINKEDIN}.`],
    ],
  },
  {
    slug: 'terms', title: 'Terms of Use | MeeBG', desc: 'The terms for using MeeBG, the free in-browser background remover.', h1: 'Terms of Use',
    sections: [
      ['Using MeeBG', 'MeeBG is a free tool by Meeket Tank. By using it you agree to these terms. If you do not agree, please do not use it.'],
      ['Your images', 'Your images stay yours. You confirm that you have the right to edit the photos you use. Because everything runs on your device, we do not receive, review or keep them.'],
      ['Acceptable use', 'Do not use MeeBG to break the law, to infringe other people\'s rights, to make misleading identity or official documents, or to harass anyone. Check the rules of any authority before using an edited photo for a passport, visa or ID.'],
      ['Your MeeBuilds account', 'An account is optional. Keep your Google sign-in secure and give accurate details. We may sign out or ban a MeeBuilds account that breaks these terms. How account details are handled is described in the Privacy Policy.'],
      ['No guarantee', 'MeeBG is provided as it is, without promises. Automatic cutouts are not always perfect, so check the result before you rely on it. The service may change, pause or end, and features may be added or removed, though we aim to keep it free.'],
      ['Liability', 'To the extent the law allows, Meeket Tank is not liable for losses that come from using or being unable to use MeeBG, including lost files or edits. Nothing here limits rights you have under the law that cannot be limited.'],
      ['Open-source components', 'MeeBG is built on open-source software and open models. Their own licences apply to those parts.'],
      ['Changes and contact', `We may update these terms, and the date above will change. Questions can be sent to Meeket Tank at ${EMAIL}, on the website ${SITE_OWNER}, or through LinkedIn: ${LINKEDIN}.`],
    ],
  },
]

export function legalPage(l, date) {
  const url = `${SITE}/${l.slug}`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(l.title)}</title>
<meta name="description" content="${esc(l.desc)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow">
<meta name="theme-color" content="#0a0f1e">
<link rel="icon" type="image/svg+xml" href="/logo.svg"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/seo.css"><script src="/analytics.js" defer></script><script src="/acct.js" defer></script>
</head>
<body>
<header class="bar"><a class="brand" href="/"><img src="/logo.svg" width="28" height="28" alt="">MeeBG</a><nav aria-label="Legal"><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav><a class="acct" data-acct href="/account">Sign in</a><a class="cta sm" href="/#app">Open editor</a></header>
<main>
<article>
<h1>${esc(l.h1)}</h1>
<p class="mut">Last updated ${date}</p>
${l.sections.map(([h, t]) => `<h2>${esc(h)}</h2>\n<p>${esc(t)}</p>`).join('\n')}
</article>
</main>
<footer><div class="fw"><div><a class="brand" href="/"><img src="/logo.svg" width="24" height="24" alt="">MeeBG</a><p>Developed by <a href="${LINKEDIN}" rel="noopener">Meeket Tank</a>.</p></div><div><h3>MeeBuilds Applications</h3><ul>${appLinks()}</ul></div></div><p class="fl"><a href="/privacy">Privacy</a> &middot; <a href="/terms">Terms</a> &middot; <a href="/account">MeeBuilds account</a></p></footer>
</body>
</html>
`
}
