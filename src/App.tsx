// src/App.tsx
// routes + auth gate: check the session once, then show the right pages.
// a signed-out visitor who opens an app page is sent to the sign-in form
// with a way back, so a shared or bookmarked link survives signing in.

import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import RoadmapView from "./pages/RoadmapView";
import ModuleView from "./pages/ModuleView";
import Review from "./pages/Review";
import Roadmaps from "./pages/Roadmaps";
import NewRoadmap from "./pages/NewRoadmap";
import Settings from "./pages/Settings";
import Admin from "./pages/Admin";
import Landing from "./pages/Landing";
import { api, ApiError, AuthContext, type User } from "./services/api";
import { cachedUser, forgetAccount } from "./services/offline";
import { usePageTitle } from "./services/pageTitle";
import { finishSignOut } from "./services/session";
import { safeNext, withNext } from "./services/next";

const NotFound = () => {
  usePageTitle("Not found");
  return (
  <div className="page not-found">
    <span className="brand-mark" aria-hidden="true">F</span>
    <h1 className="page-title">Not found</h1>
    <p className="hint">There is no page at this address.</p>
    <Link to="/" className="btn-secondary">Go to FOKUS</Link>
  </div>
  );
};

function App() {
  // undefined = still checking, null = signed out
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const location = useLocation();

  useEffect(() => {
    finishSignOut().then((out) => out ? Promise.reject(new ApiError("signed out", 401)) : api.me())
      .then(setUser)
      .catch((err) => {
        // only a 401 says nobody is signed in. offline, or behind a server that is down,
        // the last identity stays so the saved roadmaps still open
        if (err instanceof ApiError && err.status === 401) {
          forgetAccount();
          setUser(null);
        } else {
          setUser(cachedUser.read());
        }
      });
  }, []);

  // whoever is signed in stays known on this device, so the saved roadmaps open without a
  // connection from the first visit on
  useEffect(() => { if (user) cachedUser.save(user); }, [user]);

  if (user === undefined) {
    // avoid flashing the login page to someone with a live session
    return (
      <div className="boot-splash">
        <span className="brand-mark" aria-hidden="true">F</span>
        <p className="loading">Loading...</p>
      </div>
    );
  }

  // an app page with nobody signed in: the sign-in form, then straight back here
  const signIn = <Navigate to={`/login${withNext(location.pathname, location.search)}`} replace />;
  // the admin console is for admins only; anyone else who opens it goes home
  const adminOnly = (element: ReactNode) => {
    if (!user) return signIn;
    return user.isAdmin ? element : <Navigate to="/" replace />;
  };

  return (
    <AuthContext.Provider value={{ user, setUser }}>
      <Routes>
        <Route path="/login" element={user ? <Navigate to={safeNext(new URLSearchParams(location.search).get("next"))} replace /> : <Login />} />
        {/* signed out, the front door is the publicity landing page. an outlet, not the page
            itself, so nested routes can still redirect a visitor to the form */}
        <Route path="/" element={user ? <Layout /> : <Outlet />}>
          {/* admins are strictly admins: their home is the admin dashboard */}
          <Route index element={user?.isAdmin ? <Admin /> : user ? <Dashboard /> : <Landing />} />
          <Route path="roadmap/:id" element={user?.isAdmin ? <Navigate to="/admin" replace /> : user ? <RoadmapView /> : signIn} />
          <Route path="roadmap/:id/m/:index" element={user?.isAdmin ? <Navigate to="/admin" replace /> : user ? <ModuleView /> : signIn} />
          <Route path="review" element={user?.isAdmin ? <Navigate to="/admin" replace /> : user ? <Review /> : signIn} />
          <Route path="roadmaps" element={user?.isAdmin ? <Navigate to="/admin" replace /> : user ? <Roadmaps /> : signIn} />
          <Route path="new" element={user?.isAdmin ? <Navigate to="/admin" replace /> : user ? <NewRoadmap /> : signIn} />
          <Route path="settings" element={user ? <Settings /> : signIn} />
          <Route path="admin/:tab?" element={adminOnly(<Admin />)} />
        </Route>
        <Route path="*" element={user ? <Layout /> : <NotFound />}>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </AuthContext.Provider>
  );
}

export default App;
