# The renderer's image (ADR-0060): Node to run server.ts, FFmpeg to render, and Inter Bold for the
# on-screen text, linked where the server looks for it. Built by Wrangler when hosted CMOKit deploys.
FROM node:24-bookworm-slim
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
