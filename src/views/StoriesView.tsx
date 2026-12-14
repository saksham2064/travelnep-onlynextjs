'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen, Calendar, Clock, Search } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { pickToneForClimate, SafeImage } from '../components/SafeImage.tsx';
import type { TravelStory } from '../types/index.ts';

interface StoriesViewProps {
  initialStories?: TravelStory[];
}

export const StoriesView: React.FC<StoriesViewProps> = ({ initialStories = [] }) => {
  const { stories: liveStories } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  const stories = useMemo(() => {
    const map = new Map<string, TravelStory>();
    for (const s of initialStories) {
      if (s.status === 'published') map.set(s.slug, s);
    }
    for (const s of liveStories) {
      if (s.status === 'published') map.set(s.slug, s);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.title.localeCompare(b.title)
    );
  }, [initialStories, liveStories]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const s of stories) {
      if (s.category.trim()) set.add(s.category.trim());
    }
    return Array.from(set).sort();
  }, [stories]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stories.filter((s) => {
      if (selectedCategory !== 'all' && s.category !== selectedCategory) return false;
      if (!q) return true;
      return `${s.title} ${s.excerpt} ${s.category} ${s.destinationName || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [stories, searchQuery, selectedCategory]);

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="pb-6 border-b border-slate-200 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
            <BookOpen className="w-3.5 h-3.5" />
            Editorial Travel Guides
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            Travel Stories
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            In-depth Himalayan travel guides, cultural context, seasonal route notes, and practical
            preparation across Nepal.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-600">
          <Link
            href="/explore"
            className="px-3.5 py-2 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            Explore destinations
          </Link>
          <Link
            href="/assistant"
            className="px-3.5 py-2 font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap"
          >
            Ask Travel Assistance
          </Link>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search guides, regions, or topics…"
            aria-label="Search Travel Stories"
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-slate-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              selectedCategory === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            All ({stories.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Stories Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-slate-900">
            No matching Travel Stories found
          </p>
          <p className="text-sm text-slate-600">
            Try clearing your search filter or browse all published guides.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('all');
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((story) => (
            <article
              key={story.slug}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-slate-300 transition-colors"
            >
              <Link href={`/stories/${encodeURIComponent(story.slug)}`} className="block h-52 bg-slate-100 overflow-hidden">
                <SafeImage
                  src={story.coverImageUrl}
                  alt={story.coverImageAlt || story.title}
                  label={story.title}
                  sublabel={story.category}
                  tone={pickToneForClimate(story.destinationName, story.category)}
                  className="w-full h-full object-cover"
                />
              </Link>
              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span className="font-medium text-teal-800">{story.category}</span>
                    {story.destinationName && <span>· {story.destinationName}</span>}
                  </div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 leading-snug">
                    <Link
                      href={`/stories/${encodeURIComponent(story.slug)}`}
                      className="hover:text-red-700 transition-colors"
                    >
                      {story.title}
                    </Link>
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                    {story.excerpt}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3 text-xs text-slate-500">
                  <div className="flex items-center gap-3 font-mono-num">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {story.publishedAt}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {story.readingTimeLabel}
                    </span>
                  </div>
                  <Link
                    href={`/stories/${encodeURIComponent(story.slug)}`}
                    className="inline-flex items-center gap-1 font-semibold text-red-700 hover:text-red-800 whitespace-nowrap"
                  >
                    Read More
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
