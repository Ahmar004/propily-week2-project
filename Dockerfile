FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
# set up the database (safe to repeat), then start the app
CMD ["sh", "-c", "node scripts/setup.ts && npx next start -p 3000"]
