FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run generate:examples && npm run build
ENV NODE_ENV=production
ENV DATA_DIR=/app/data
ENV PORT=8080
VOLUME /app/data
EXPOSE 8080
CMD ["npm", "start"]
