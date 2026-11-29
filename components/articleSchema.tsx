import { siteMetadata } from '@/utils/siteMetadata'

interface ArticleSchemaProps {
  title: string
  description: string
  slug: string
  publishedAt: string
  updatedAt?: string
  tags?: string[]
  image?: string
}

export default function ArticleSchema({
  title,
  description,
  slug,
  publishedAt,
  updatedAt,
  tags,
  image,
}: ArticleSchemaProps) {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: title,
    description,
    url: `${siteMetadata.siteUrl}/posts/${slug}`,
    image: image || `${siteMetadata.siteUrl}/avatar.svg`,
    datePublished: publishedAt,
    dateModified: updatedAt || publishedAt,
    author: {
      '@type': 'Person',
      name: 'Swapnaneel Patra',
      url: siteMetadata.siteUrl,
      sameAs: [
        siteMetadata.github,
        siteMetadata.gitlab,
        siteMetadata.linkedin,
      ].filter(Boolean),
    },
    publisher: {
      '@type': 'Person',
      name: 'Swapnaneel Patra',
      logo: {
        '@type': 'ImageObject',
        url: `${siteMetadata.siteUrl}/avatar.svg`,
      },
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `${siteMetadata.siteUrl}/posts/${slug}`,
    },
    keywords: tags?.join(', '),
    articleSection: 'Technology',
    inLanguage: 'en-US',
  }

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  )
}