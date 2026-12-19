// src/components/Layout.tsx
// the app shell: on a narrow screen the phone bar comes first in the column,
// so it sits above the course bar instead of sliding under it
import { Outlet } from 'react-router-dom'
import MobileMenu from './MobileMenu'
import Sidebar from './Sidebar'
import OfflineNotice from './OfflineNotice'

const Layout = () => {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <MobileMenu />
      <Sidebar />
      <main className="main-canvas" id="main" tabIndex={-1}>
        <OfflineNotice />
        <Outlet />
      </main>
    </div>
  )
}

export default Layout
