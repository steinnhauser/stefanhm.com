PORT ?= 8000
PORTFOLIO := uv run --quiet scripts/portfolio.py

.DEFAULT_GOAL := help

.PHONY: help run scan portfolio

help: ## List the targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-10s %s\n", $$1, $$2}'

run: ## Preview at http://localhost:8000 with live reload (make run PORT=3000 to change it)
	python3 scripts/serve.py --port $(PORT)

scan: ## Draft or extend portfolio/<project>/project.toml from the drawings' title blocks
	$(PORTFOLIO) scan

portfolio: ## Publish the sheets marked publish = true into site/verkefni/
	$(PORTFOLIO) build
