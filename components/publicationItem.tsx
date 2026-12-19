"use client"

import { Link } from 'next-view-transitions'
import { Fragment } from "react"
import { PublicationAuthor, PublicationMetaItem } from "@/utils/getPublications"

interface PublicationItemProps {
  title: string
  authors: PublicationAuthor[]
  venue: string
  meta: PublicationMetaItem[]
}

function getPublicationTypeColor(label: string) {
  switch (label.toLowerCase()) {
    case 'conference':
      return 'text-blue-700 dark:text-blue-300'
    case 'journal':
      return 'text-green-700 dark:text-green-300'
    case 'preprint':
      return 'text-amber-800 dark:text-amber-300'
    default:
      return 'text-gray-700 dark:text-gray-200'
  }
}

export default function PublicationItem({ title, authors, venue, meta }: PublicationItemProps) {

  return (
    <article className="py-4">
      <h3 className="text-base font-medium text-gray-900 dark:text-gray-100 line-clamp-2 mb-1">
        {title}
      </h3>

      <p className="text-sm text-gray-600 dark:text-gray-400 mb-0.5">
        {authors.map((author, index) => (
          <Fragment key={author.name}>
            <span className={author.isMe ? "font-semibold" : undefined}>{author.name}</span>
            {index < authors.length - 1 && ", "}
          </Fragment>
        ))}
      </p>

      <p className="text-sm text-gray-500 dark:text-gray-400 italic mb-2 line-clamp-1">
        {venue}
      </p>

      <div className="flex flex-wrap items-center gap-2 text-sm text-gray-400 dark:text-gray-500">
        {meta.map((item, i) => (
          <Fragment key={i}>
            <span className="text-gray-700 dark:text-gray-200">[</span>
            {item.kind === 'link' && item.url ? (
              <Link
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`transition-colors cursor-pointer ${item.url === '#' ? 'text-gray-500 dark:text-gray-400 cursor-default' : 'text-gray-500 dark:text-gray-400 hover:underline'}`}
              >
                {item.label}
              </Link>
            ) : (
              <span className={item.kind === 'type'
                ? `${getPublicationTypeColor(item.label)} capitalize`
                : 'text-gray-700 dark:text-gray-200'}>
                {item.label}
              </span>
            )}
            <span className="text-gray-700 dark:text-gray-200">]</span>
          </Fragment>
        ))}
      </div>
    </article>
  )
}
