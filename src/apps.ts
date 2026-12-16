// The six MeeApps. Flip `live` to true (and check the url) when an app is published; until then it shows as "soon".
export interface MeeApp { name: string; url: string; blurb: string; live: boolean; current?: boolean }
export const MEE_APPS: MeeApp[] = [
  { name: 'MeeBI', url: 'https://meebi.meeket.in', blurb: 'Spreadsheets and analytics', live: true },
  { name: 'MeeForms', url: 'https://meeforms.meeket.in', blurb: 'Forms, quizzes and surveys', live: true },
  { name: 'MeeSite', url: 'https://meesite.meeket.in', blurb: 'Website builder', live: true },
  { name: 'MeeVE', url: 'https://meeve.meeket.in', blurb: 'Free video editor', live: false }, // PLACEHOLDER url until published
  { name: 'MeePDF', url: 'https://meepdf.meeket.in', blurb: 'PDF tools', live: false }, // PLACEHOLDER url until published
  { name: 'MeeBG', url: 'https://meebg.meeket.in', blurb: 'Background remover', live: false, current: true }, // PLACEHOLDER url until published
]
