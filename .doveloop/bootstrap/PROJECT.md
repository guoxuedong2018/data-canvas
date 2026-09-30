# DoveLoop Project Bootstrap

This file is generated from .doveloop/profile.json for agent and host consumption. Structured truth lives in .doveloop/profile.json.

## Project

> Data Canvas is a Next.js data workspace with WebSocket collaboration, Prisma persistence, and a Python execution service.

- Type: web-app
- Languages: JavaScript, Python, TypeScript
- Frameworks: Biome, ESLint, Next.js, Prisma, React, Tailwind CSS, Zod
- Package managers: npm
- Source roots: src, server, prisma, scripts

## Harness

- Mode: observe
- FRS policy: non-trivial-changes
- Default language: zh-CN
- Host integrations: none

## Default Include

- src/**
- server/**
- prisma/**
- scripts/**
- docs/**
- stress-test/**
- package.json
- package-lock.json
- next.config.js
- tsconfig.json
- tailwind.config.ts
- postcss.config.mjs
- biome.json
- eslint.config.mjs
- docker-compose.yml
- docker-compose.prod.yml

## Default Exclude

- **/.env*
- **/node_modules/**
- .next/**
- build/**
- coverage/**
- out/**
- uploads/**
- **/*.log
- **/*.pem
- src/generated/**
- prisma/dev.db

## Validation

- ./node_modules/.bin/tsc --noEmit
- ./node_modules/.bin/biome check src server scripts
- npm run build

## Context Budget

- Per file max chars: 12000
- Total max chars: 60000
- Truncation warning: once
