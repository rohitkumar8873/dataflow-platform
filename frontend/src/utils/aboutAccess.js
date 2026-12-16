import { getRole } from '../services/authToken'

// Who sees "How to implement" on the About page: only the owner.
// Inside the app a null role means login is switched off (local run), which is the owner too.
// Guests ('guest'), connected workspaces ('user') and the public page never see it.
// This only hides text; the code is public on GitHub and holds no secrets.
export function canSeeSetup(role = getRole()) {
  return role === null || role === 'admin'
}
