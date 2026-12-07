# Runs the cloudmail email MCP server over stdio.
# Set CLOUDMAIL_URL and CLOUDMAIL_TOKEN; without them it still answers
# initialize and tools/list, so directory checks work with no credentials.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY bin ./bin
COPY snapshot ./snapshot
ENTRYPOINT ["node", "bin/cloudmail-mcp.js"]
