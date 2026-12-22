help: ## Show this help
	@grep -E "^[a-z]+:.*##" $(MAKEFILE_LIST) | sed "s/:.*## /\t/"

test: ## Run the tests
	node --test

dev: ## Serve on http://localhost:8788 with the Cloudflare headers
	npx wrangler pages dev public

deploy: test ## Publish to Cloudflare Pages
	npx wrangler pages deploy public --project-name flakewish

.PHONY: help test dev deploy
