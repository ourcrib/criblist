# The Astro/Starlight documentation site, built static and served by nginx.
#
# This image exists for the preview environment only. The published site is
# built by `deploy-site.yml` and served from GitHub Pages; this is how a pull
# request gets a live copy of `site/` next to its API/web preview, so a change
# to the docs is exercised over the real wildcard hostname before it merges.

FROM node:22-alpine AS build

WORKDIR /app/site

# The site is its own npm package — not one of the api/web workspaces — resolved
# by its own lockfile, so it is installed standalone rather than from the root
# tree.
COPY site/package.json site/package-lock.json ./
RUN npm ci

COPY site/ ./

# The preview serves the site at the hostname root, so `SITE_BASE=/` keeps every
# link and asset base-relative (no `/criblist` prefix — the GitHub Pages project
# prefix only applies to Pages). `SITE_URL` is the canonical origin baked into
# the sitemap, `og:` tags and the generated `llms.txt`; page-to-page links are
# all relative, so the published origin stays correct no matter which preview
# hostname the image is served from.
ARG SITE_BASE=/
ARG SITE_URL=https://www.criblist.ca
ENV SITE_BASE=$SITE_BASE \
    SITE_URL=$SITE_URL

RUN npm run build

FROM nginx:alpine

COPY --from=build /app/site/dist /usr/share/nginx/html
COPY site/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80