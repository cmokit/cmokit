# The renderer's image (ADR-0060): Node to run server.ts, FFmpeg to render, and Inter Bold for the
# on-screen text, linked where the server looks for it. Built by Wrangler when hosted CMOKit deploys.
# The base is CMOKit's own copy of the official node:24-bookworm-slim for linux/amd64, pinned by
# digest (ADR-0063). The base-image workflow copies newer ones; moving to one is a change to this line.
FROM ghcr.io/cmokit/node:24-bookworm-slim@sha256:987aaf3d2df4ec9686fff519d7a4f88b30843b1eed8576c14a045db49fcced96
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg fonts-inter fontconfig \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /usr/local/share/renderer \
  && ln -s "$(fc-match -f '%{file}' 'Inter:style=Bold')" /usr/local/share/renderer/font.otf \
  && test -s /usr/local/share/renderer/font.otf
WORKDIR /app
RUN echo '{ "type": "module" }' > package.json
COPY server.ts ./
ENV PORT=8080 RENDER_JOBS=/tmp/jobs RENDER_FONT=/usr/local/share/renderer/font.otf
EXPOSE 8080
USER node
CMD ["node", "server.ts"]
