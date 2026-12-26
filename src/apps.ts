// The seven MeeApps live in apps.json (also read by the SEO page generator).
// Flip `live` to true when an app is published (MeeDwell is not live yet). MeeCut is the new name of MeeVE.
import list from './apps.json'
export interface MeeApp { name: string; url: string; blurb: string; live: boolean; current?: boolean }
export const MEE_APPS: MeeApp[] = list
