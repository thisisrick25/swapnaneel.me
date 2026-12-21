"use client"

import { Project } from '@/utils/getProjects'
import { LuArrowUpRight, LuGithub, LuExternalLink } from "react-icons/lu"
import { fira_code } from '@/fonts'

export default function ProjectItem({ title, description, link, liveUrl, tags }: Project) {
  const slug = title.toLowerCase().replace(/\s+/g, '-')

  return (
    <article className="group flex flex-col h-full p-3 border border-gray-200 dark:border-zinc-800">
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="flex flex-col flex-grow"
        aria-label={`View ${title} project`}
      >
        <div className="flex items-start justify-between gap-4 mb-2">
          <h3
            className="text-base font-semibold text-gray-900 dark:text-gray-100 hover-dim-title transition-colors line-clamp-2"
            style={{ viewTransitionName: `project-title-${slug}` }}
          >
            {title}
          </h3>
          <LuArrowUpRight className="w-5 h-5 text-gray-400 opacity-0 -translate-y-1 translate-x-1 group-hover:opacity-100 group-hover:translate-y-0 group-hover:translate-x-0 transition-all shrink-0" />
        </div>

        {description && description.trim() && (
          <p className="text-sm text-gray-500 dark:text-gray-400 line-clamp-4 mb-3 flex-grow">
            {description}
          </p>
        )}

        {tags && tags.length > 0 && (
          <div className={`mt-auto text-xs text-gray-400 dark:text-gray-500 line-clamp-2 ${fira_code.className}`}>
            {tags.join(' · ')}
          </div>
        )}
      </a>

      <div className="flex items-center gap-3 mt-3 pt-3 border-t border-gray-100 dark:border-zinc-800">
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100 transition-colors"
        >
          <LuGithub className="w-3.5 h-3.5" />
          View Code
        </a>
        {liveUrl && (
          <a
            href={liveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100 transition-colors"
          >
            <LuExternalLink className="w-3.5 h-3.5" />
            Live
          </a>
        )}
      </div>
    </article>
  )
}
