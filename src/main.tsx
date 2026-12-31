import '@fontsource/gilda-display/latin-400.css'
import '@fontsource/gilda-display/latin-ext-400.css'
import '@fontsource-variable/hanken-grotesk/index.css'
import './styles.css'
import { lazy, StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Concierge } from './pages/Concierge.tsx'
import { Restaurants } from './pages/Restaurants.tsx'
import { RestaurantPage } from './pages/Restaurant.tsx'
import { Compare } from './pages/Compare.tsx'
import { TableBar } from './pages/Table.tsx'
import { ArtDefs } from './art.tsx'
import { Waiting } from './ui.tsx'

const Admin = lazy(() => import('./admin/Admin.tsx'))

function App() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return <>
    <ArtDefs />
    <header className="top">
      <Link to="/" className="wordmark" aria-label="THE TABLE, startsida">THE TABLE</Link>
      <nav aria-label="Huvudmeny"><NavLink to="/" end>Concierge</NavLink><NavLink to="/restauranger">Restauranger</NavLink><NavLink to="/jamfor">Jämför</NavLink></nav>
    </header>
    <main>
      <Suspense fallback={<Waiting />}>
        <Routes>
          <Route path="/" element={<Concierge />} />
          <Route path="/restauranger" element={<Restaurants />} />
          <Route path="/r/:slug" element={<RestaurantPage />} />
          <Route path="/jamfor" element={<Compare />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="*" element={<section className="page"><h1>Sidan finns inte</h1><p><Link to="/">Till conciergen</Link></p></section>} />
        </Routes>
      </Suspense>
    </main>
    {!pathname.startsWith('/admin') && <footer className="foot"><p>Priser och rätter kommer från restaurangernas menyer och kan ha ändrats. Adresser och öppettider: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMaps bidragsgivare</a>.</p><Link to="/admin">Administration</Link></footer>}
    <TableBar />
  </>
}
createRoot(document.getElementById('root')!).render(<StrictMode><HashRouter><App /></HashRouter></StrictMode>)
