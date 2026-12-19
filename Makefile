.PHONY: help install dev build preview clean

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-10s %s\n", $$1, $$2}'

install: ## Install dependencies
	npm install

dev: ## Start dev server (http://localhost:5173)
	npm run dev

build: ## Production build -> dist/
	npm run build

preview: build ## Preview the production build locally
	npm run preview

clean: ## Remove build output and dependencies
	rm -rf dist node_modules
