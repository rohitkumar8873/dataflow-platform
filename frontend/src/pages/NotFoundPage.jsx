import { NavLink } from 'react-router-dom'

function NotFoundPage() {
  return (
    <div className="text-center mt-20">
      <h2 className="text-4xl font-bold text-slate-800">404</h2>
      <p className="mt-2 text-slate-600">This page does not exist.</p>
      <NavLink to="/" className="inline-block mt-6 text-indigo-600 hover:underline">
        Back to Overview
      </NavLink>
    </div>
  )
}

export default NotFoundPage