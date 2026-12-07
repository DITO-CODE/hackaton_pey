import { Link, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { Feed } from './pages/Feed'
import { JobDetail } from './pages/JobDetail'
import { MyJobs } from './pages/MyJobs'
import { TechnicianProfile } from './pages/TechnicianProfile'
import { Technicians } from './pages/Technicians'

function NotFound() {
  return (
    <section className="card text-center">
      <p>No encontramos esa página.</p>
      <Link to="/" className="font-semibold text-brand-700">
        Volver a los trabajos
      </Link>
    </section>
  )
}

export function App({ embedded = false }: { embedded?: boolean }) {
  return (
    <Routes>
      <Route element={<Layout embedded={embedded} />}>
        <Route index element={<Feed />} />
        <Route path="trabajos/:id" element={<JobDetail />} />
        <Route path="mis-trabajos" element={<MyJobs />} />
        <Route path="tecnicos" element={<Technicians />} />
        <Route path="tecnicos/:id" element={<TechnicianProfile />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
