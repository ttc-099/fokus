// src/components/Layout.tsx
// the app shell: the app bar on top, the offline notice under it, then the
// navigation drawer beside the canvas. on a phone the drawer is gone and its
// contents live in the sheet
import { Outlet } from 'react-router-dom'
import MobileMenu from './MobileMenu'
import OfflineNotice from './OfflineNotice'
import Sidebar from './Sidebar'
import { useTopOnNewPage } from '../services/scroll'

const Layout = () => {
  useTopOnNewPage()
  return (
  <div className="app-shell">
    <a className="skip-link" href="#main">Skip to content</a>
    <MobileMenu />
    <OfflineNotice />
    <div className="shell-body">
      <Sidebar />
      <main className="main-canvas" id="main" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  </div>
  )
}

export default Layout
