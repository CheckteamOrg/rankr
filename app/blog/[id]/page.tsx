import { cache } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BlogView } from "@/components/BlogView";
import type { Blog } from "@/types/database";
import { attachPublicProfiles } from "@/utils/publicProfiles";
import {
  createClient,
  createPublicClient,
  createServiceClient,
} from "@/utils/supabase/server";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";

export const dynamic = "force-dynamic";

const loadPublishedBlogCached = cache(async (id: string) => {
  const supabase = createPublicClient();
  const { data: blog } = await supabase
    .from("blogs")
    .select(
      `
      *,
      seasons ( id, name, slug, leagues ( id, name, short_name, slug, logo_url ) )
    `
    )
    .eq("id", id)
    .eq("status", "published")
    .maybeSingle();

  if (!blog) return null;
  const [hydrated] = await attachPublicProfiles(supabase, [blog]);
  return hydrated ?? null;
});

const loadDraftBlogByPreviewToken = cache(
  async (id: string, previewToken: string) => {
    const token = previewToken.trim();
    if (!token) return null;
    try {
      const service = createServiceClient();
      const { data: blog } = await service
        .from("blogs")
        .select(
          `
          *,
          seasons ( id, name, slug, leagues ( id, name, short_name, slug, logo_url ) )
        `
        )
        .eq("id", id)
        .eq("preview_token", token)
        .eq("status", "draft")
        .maybeSingle();
      if (!blog) return null;
      const [hydrated] = await attachPublicProfiles(service, [blog]);
      return hydrated ?? null;
    } catch {
      return null;
    }
  }
);

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ preview?: string }>;
}): Promise<Metadata> {
  const [{ id }, { preview }] = await Promise.all([params, searchParams]);
  const published = await loadPublishedBlogCached(id);
  const isDraftPreview = !published && Boolean(preview);
  const blog = published
    ? published
    : preview
    ? await loadDraftBlogByPreviewToken(id, preview)
    : null;

  if (!blog) {
    return { title: "Rankr — Blog" };
  }

  if (isDraftPreview) {
    return {
      title: `[Private Draft] ${blog.title} — Rankr`,
      robots: { index: false, follow: false },
    };
  }

  const author =
    blog.author_name?.trim() || blog.profiles?.username || "Author";
  const description = blog.subtitle?.trim() || `By ${author}`;

  return {
    title: `${blog.title} — Rankr`,
    description,
    alternates: { canonical: `/blog/${id}` },
    openGraph: {
      siteName: "Rankr",
      title: blog.title,
      description,
      type: "article",
      ...(blog.banner_url ? { images: [{ url: blog.banner_url }] } : {}),
    },
    twitter: {
      card: blog.banner_url ? "summary_large_image" : "summary",
      title: blog.title,
      description,
      ...(blog.banner_url ? { images: [blog.banner_url] } : {}),
    },
  };
}

export default async function BlogPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const [{ id }, { preview }] = await Promise.all([params, searchParams]);
  const [publishedBlog, auth] = await Promise.all([
    loadPublishedBlogCached(id),
    getServerAuthContext(),
  ]);

  let blog = publishedBlog;
  let isDraftPreview = false;

  if (!blog && preview) {
    const previewBlog = await loadDraftBlogByPreviewToken(id, preview);
    if (previewBlog) {
      blog = previewBlog;
      isDraftPreview = true;
    }
  }

  if (!blog && auth.user) {
    const supabase = await createClient();
    const { data: privateBlog } = await supabase
      .from("blogs")
      .select(
        `
        *,
        seasons ( id, name, slug, leagues ( id, name, short_name, slug, logo_url ) )
      `
      )
      .eq("id", id)
      .maybeSingle();

    if (privateBlog) {
      const [hydrated] = await attachPublicProfiles(supabase, [privateBlog]);
      blog = hydrated ?? null;
    }
  }

  if (!blog) {
    notFound();
  }

  const isOwner = Boolean(auth.user && auth.user.id === blog.user_id);
  const isAdmin = auth.isAdmin;

  if (blog.status !== "published" && !isDraftPreview && !isOwner && !isAdmin) {
    notFound();
  }

  return (
    <BlogView
      blog={blog as unknown as Blog}
      isOwner={isOwner}
      isAdmin={isAdmin}
      isDraftPreview={isDraftPreview || blog.status !== "published"}
    />
  );
}
