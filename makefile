.PHONY: package test lint build check

package:
	npm run build

test:
	npm test

lint:
	npm run lint

build:
	npm run build

check:
	npm run check
