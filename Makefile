PORT ?= 8000

.DEFAULT_GOAL := help

.PHONY: help run

help: ## List the targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-6s %s\n", $$1, $$2}'

run: ## Preview at http://localhost:8000 with live reload (make run PORT=3000 to change it)
	python3 scripts/serve.py --port $(PORT)
