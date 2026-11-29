import { siteMetadata } from '@/utils/siteMetadata'

export default function PersonSchema() {
  const sameAs = [
    siteMetadata.github,
    siteMetadata.gitlab,
    siteMetadata.linkedin,
    siteMetadata.googleScholar,
    siteMetadata.orcid ? `https://orcid.org/${siteMetadata.orcid}` : '',
    siteMetadata.wikidataId ? `https://www.wikidata.org/wiki/${siteMetadata.wikidataId}` : '',
  ].filter(Boolean)

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: 'Swapnaneel Patra',
    url: siteMetadata.siteUrl,
    image: `${siteMetadata.siteUrl}/avatar.svg`,
    sameAs,
    description: 'M.Tech AI & Data Science student at IIT Patna. Building practical tools with data, ML, and open source.',
    worksFor: {
      '@type': 'Organization',
      name: 'IIT Patna',
      url: 'https://www.iitp.ac.in',
    },
    alumniOf: {
      '@type': 'EducationalOrganization',
      name: 'IIT Patna',
      url: 'https://www.iitp.ac.in',
    },
    knowsAbout: ['Machine Learning', 'Data Science', 'Open Source', 'Python', 'AI', 'Deep Learning'],
    jobTitle: 'Graduate Student (M.Tech)',
    affiliation: {
      '@type': 'EducationalOrganization',
      name: 'IIT Patna',
    },
  }

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  )
}