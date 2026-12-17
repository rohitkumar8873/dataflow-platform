import { useOutletContext } from 'react-router-dom'
import Card from '../ui/Card'
import ProjectNameForm from './ProjectNameForm'
import { getRole } from '../../services/authToken'

// Settings: the project's name and description for the current catalog
export default function ProjectCard() {
  const { project, setProject } = useOutletContext() || {}
  if (!project) return null
  return (
    <Card title={`Project (catalog ${project.catalog})`}>
      {getRole() === 'guest'
        ? <p className="text-sm text-slate-700">{project.name || 'Not named yet'}{project.tagline ? `: ${project.tagline}` : ''}</p>
        : <ProjectNameForm key={project.name} info={project} onSaved={setProject} />}
    </Card>
  )
}
