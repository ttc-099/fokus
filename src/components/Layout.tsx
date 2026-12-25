// src/components/Layout.tsx
// the app shell. a wide screen has the bar on top and the navigation drawer beside
// the page. a phone has the page and the tabs under it, and inside a module only
// the bar that leads back
import { Outlet } from 'react-router-dom'
import OfflineNotice from './OfflineNotice'
import Sidebar from './Sidebar'
import TabBar from './TabBar'
import TopBar from './TopBar'
import { usePhone } from '../services/screen'
import { useTopOnNewPage } from '../services/scroll'

const Layout = () => {
  useTopOnNewPage()
  const phone = usePhone()
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      {!phone && <TopBar />}
      <OfflineNotice />
      <div className="shell-body">
        <Sidebar />
        <main className="main-canvas" id="main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
      {phone && <TabBar />}
    </div>
  )
}

export default Layout
