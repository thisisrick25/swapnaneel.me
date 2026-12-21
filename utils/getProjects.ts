import projectsData from '@/data/projects.json'

export type Project = {
  title: string
  description: string
  link: string
  liveUrl?: string
  tags: string[]
  featured: boolean
}

type StaticProject = Pick<Project, 'link' | 'featured'> & Partial<Omit<Project, 'link' | 'featured'>>

function normalizeStaticProject(project: StaticProject): Project {
  const repositoryName = project.link.match(/^https:\/\/github\.com\/[^/]+\/([^/?#]+)/i)?.[1]

  return {
    title: project.title?.trim() || repositoryName || project.link || 'Untitled project',
    description: project.description ?? '',
    link: project.link,
    liveUrl: project.liveUrl,
    tags: project.tags ?? [],
    featured: project.featured,
  }
}

async function fetchFromGitHub(link: string, liveUrl?: string): Promise<Project | null> {
  const match = link.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+?)\/?$/)
  if (!match) return null

  const [, owner, repo] = match

  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: { Accept: 'application/vnd.github+json' },
    })
    if (!res.ok) return null

    const data = await res.json()
    const topics: string[] = data.topics || []

    return {
      title: data.name || owner + '/' + repo,
      description: data.description || '',
      link,
      liveUrl,
      tags: topics,
      featured: false,
    }
  } catch {
    return null
  }
}

export async function getProjects(): Promise<Project[]> {
  try {
    const staticProjects = projectsData as StaticProject[]

    const fetched = await Promise.all(
      staticProjects.map(async (project) => {
        const github = await fetchFromGitHub(project.link, project.liveUrl)
        return github
          ? { ...github, featured: project.featured }
          : normalizeStaticProject(project)
      })
    )

    return fetched
  } catch (error) {
    console.error('Error fetching projects:', error)
    return (projectsData as StaticProject[]).map(normalizeStaticProject)
  }
}
