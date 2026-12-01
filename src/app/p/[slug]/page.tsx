import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/server/db';
import { safeRead, DatabaseUnavailable } from '@/server/db-guard';
import { getT } from '@/server/i18n';
import { SITE_URL, absolutePath, clampDescription, pageMetadata } from '@/server/seo';
import { JsonLd } from '@/components/seo/json-ld';
import { categoryLabel, articleLabel, helplineLabel } from '@/content/labels';
import { Icon, type IconName } from '@/components/ui/icon';
import { SiteChrome } from '@/components/layout/site-chrome';
import { AskBoxGate } from '@/components/ask/ask-box-gate';
import { Breadcrumbs } from '@/components/layout/breadcrumbs';

/** Always current: the owner can add an article at any time. */
export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { t, lang } = await getT();

  // Guarded: metadata is generated before the page body, so an unguarded read
  // here would throw before the page's own guard could answer.
  const category = await safeRead(
    `category-meta:${slug}`,
    () =>
      prisma.category.findUnique({
        where: { slug },
        select: { title: true, subtitle: true },
      }),
    undefined,
  );

  if (category === undefined) {
    return { title: t('cat.notFound'), robots: { index: false, follow: false } };
  }
  if (!category) return { title: t('cat.notFound'), robots: { index: false, follow: false } };

  /*
   * The tab title follows the visitor's language, the same as the heading on
   * the page. Until this was changed the title was whatever she wrote in the
   * database, so a Tamil visitor read Tamil all the way down the page and then
   * saw a Hindi word in the browser tab — the one place a language switch
   * visibly fails, because the tab is the first thing on screen.
   */
  const title = categoryLabel(lang, slug, 'title', category.title);
  const description = category.subtitle
    ? categoryLabel(lang, slug, 'subtitle', category.subtitle)
    : `${title} — ${t('home.metaTitle')}`;

  return pageMetadata({
    path: `/p/${slug}`,
    lang,
    title,
    description: clampDescription(description),
  });
}

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { t, tf, lang } = await getT();

  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'VARSHA SAMADHAN AI';

  const category = await safeRead(
    `category:${slug}`,
    () =>
      prisma.category.findFirst({
        where: { slug, isActive: true },
        select: { id: true, slug: true, title: true, subtitle: true, icon: true },
      }),
    undefined,
  );

  /*
   * `undefined` means "the database could not answer", and a category that is
   * genuinely missing returns `null`. They are not the same and must not look the
   * same: telling a visitor the page does not exist when the database is merely
   * down sends them away from a page that is perfectly fine.
   */
  if (category === undefined) {
    return (
      <SiteChrome siteName={siteName}>
        <div className="wrap-narrow py-12">
          <DatabaseUnavailable language={lang} />
        </div>
      </SiteChrome>
    );
  }
  if (!category) notFound();

  /*
   * The headings as this visitor should read them.
   *
   * Each one is decided here rather than at every use: `categoryLabel` asks the
   * same question each time — has she edited this since it was translated? — and
   * answering it once keeps the heading, the tab title, the breadcrumb and the
   * ask box from ever disagreeing with each other on the same page.
   */
  const heading = categoryLabel(lang, category.slug, 'title', category.title);
  const subheading = category.subtitle
    ? categoryLabel(lang, category.slug, 'subtitle', category.subtitle)
    : null;

  const articles = await safeRead(
    `category:${slug}:articles`,
    () =>
      prisma.article.findMany({
        where: { categoryId: category.id, isPublished: true },
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          slug: true,
          title: true,
          summary: true,
          isEmergency: true,
          helpline: true,
        },
      }),
    [],
  );

  const others = await safeRead(
    `category:${slug}:others`,
    () =>
      prisma.category.findMany({
        where: { isActive: true, id: { not: category.id } },
        orderBy: { sortOrder: 'asc' },
        select: { slug: true, title: true },
        take: 8,
      }),
    [],
  );

  /*
   * The machine-readable version of this page: a collection, the articles in
   * it, and the trail that led here. Google uses the breadcrumb to show the
   * category path under the result instead of the raw URL, which is the
   * difference between "varsha-samadhan.vercel.app › p › ..." and a name a
   * person recognises.
   */
  const pageUrl = absolutePath(`/p/${slug}`, lang);
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${pageUrl}#page`,
        url: pageUrl,
        name: heading,
        ...(subheading ? { description: subheading } : {}),
        inLanguage: lang,
        isPartOf: { '@id': `${SITE_URL}/#website` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: articles.length,
          itemListElement: articles.map((item, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: articleLabel(lang, item.slug, 'title', item.title),
            url: absolutePath(`/p/${slug}/${item.slug}`, lang),
          })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: t('nav.home'), item: absolutePath('/', lang) },
          { '@type': 'ListItem', position: 2, name: heading, item: pageUrl },
        ],
      },
    ],
  };

  return (
    <SiteChrome siteName={siteName}>
      <JsonLd data={structuredData} />
      <div className="wrap-narrow py-8 sm:py-12">
        <Breadcrumbs
          ariaLabel={t('nav.path')}
          items={[{ href: '/', label: t('nav.home') }, { label: heading }]}
        />

        <header className="mt-4 text-center">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-saffron-soft text-saffron-deep">
            <Icon name={category.icon as IconName} size={32} />
          </span>
          <h1 className="mt-4">{heading}</h1>
          {subheading ? <p className="mt-2 text-ink-muted">{subheading}</p> : null}
          {articles.length > 0 ? (
            <p className="mt-2 text-sm text-ink-subtle">
              {tf('article.count', { count: articles.length })}
            </p>
          ) : null}
        </header>

        {/* ------------------------------------------------- ask in context */}
        <div className="card mt-9 border-saffron bg-saffron-soft/30 p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-saffron-deep">
            <Icon name="mic" size={22} />
            {t('article.askAbout')}
          </h2>
          <div className="mt-4">
            <AskBoxGate
              category={heading}
              suggested={articles.slice(0, 3).map((a) => {
                const label = articleLabel(lang, a.slug, 'title', a.title);
                return {
                  label,
                  question: a.summary ? articleLabel(lang, a.slug, 'summary', a.summary) : label,
                };
              })}
            />
          </div>
        </div>

        {/* ------------------------------------------------------- articles */}
        {/*
          The sacred category is nearly empty — it has a subtitle promising
          "read and listen", and, in production, no articles at all. The
          listening page is where that promise is kept: real recordings of
          aartis and bhajans, in real voices. It is offered before the empty
          notice, so the visitor is not sent away from a category that does
          have something to give them.
        */}
        {slug === 'pavan-grah-aur-aarti' ? (
          <Link
            href="/aarti"
            className="card mt-8 flex items-center gap-4 border-saffron bg-saffron-soft/40 p-5 transition-all hover:-translate-y-0.5 hover:shadow-lift sm:p-6"
          >
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-surface text-saffron-deep">
              <Icon name="om" size={24} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-bold text-ink">{t('aarti.title')}</span>
              <span className="mt-1 block text-ink-muted">{t('aarti.intro')}</span>
            </span>
            <Icon name="arrow" size={22} className="shrink-0 text-ink-subtle" />
          </Link>
        ) : null}

        {articles.length === 0 ? (
          <p className="card mt-8 p-8 text-center text-ink-muted">{t('cat.empty')}</p>
        ) : (
          <section aria-labelledby="articles-heading" className="mt-10">
            <h2 id="articles-heading" className="sr-only">
              {tf('article.heading', { category: heading })}
            </h2>
            <ul className="space-y-4">
              {articles.map((article) => (
                <li key={article.id}>
                  <Link
                    href={`/p/${category.slug}/${article.slug}`}
                    className={`card flex items-start gap-4 p-5 transition-all hover:-translate-y-0.5 hover:shadow-lift sm:p-6 ${
                      article.isEmergency ? 'border-rose/40' : ''
                    }`}
                  >
                    <span
                      className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${
                        article.isEmergency ? 'bg-rose-soft text-rose' : 'bg-saffron-soft text-saffron-deep'
                      }`}
                    >
                      <Icon name={article.isEmergency ? 'alert' : 'scroll'} size={24} />
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-bold text-ink">
                          {articleLabel(lang, article.slug, 'title', article.title)}
                        </span>
                        {article.isEmergency ? (
                          <span className="rounded-full bg-rose-soft px-2.5 py-0.5 text-xs font-bold text-rose">
                            {t('article.emergency')}
                          </span>
                        ) : null}
                      </span>
                      {article.summary ? (
                        <span className="mt-1 block text-ink-muted">
                          {articleLabel(lang, article.slug, 'summary', article.summary)}
                        </span>
                      ) : null}
                      {article.helpline ? (
                        <span className="mt-2 block font-bold text-rose">{helplineLabel(lang, article.helpline)}</span>
                      ) : null}
                    </span>

                    <Icon name="arrow" size={22} className="mt-3 shrink-0 text-ink-subtle" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* -------------------------------------------------- other topics */}
        {others.length > 0 ? (
          <section aria-labelledby="others-heading" className="mt-12 border-t border-line pt-8">
            <h2 id="others-heading">{t('article.others')}</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {others.map((other) => (
                <li key={other.slug}>
                  <Link
                    href={`/p/${other.slug}`}
                    className="inline-flex items-center rounded-full border-2 border-line bg-surface px-4 py-2.5 font-semibold transition-colors hover:border-saffron hover:text-saffron-deep"
                  >
                    {categoryLabel(lang, other.slug, 'title', other.title)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* The article bodies are the owner's own writing and are not
            translated. Saying so beats a Tamil interface above a Hindi article. */}
        {lang !== 'hi' ? (
          <p className="mt-10 rounded-md border border-line bg-saffron-soft/40 px-4 py-3 text-sm text-ink-soft">
            {t('language.articlesIn')} {t('language.articlesInHint')}
          </p>
        ) : null}
      </div>
    </SiteChrome>
  );
}