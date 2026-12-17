# Needs only Node.js 22.12+: pnpm runs through npm exec at the version the lockfile was made with.
PNPM := npm exec --yes pnpm@11.0.7 --
CLI := node dist/cli.js

.PHONY: setup build test test-live install demo clean-b2 browser

setup:            ## install dependencies and build dist/
	$(PNPM) install --frozen-lockfile
	$(PNPM) run compile

build:            ## rebuild dist/ after changing src/ (dist/ is committed)
	$(PNPM) run compile

test:             ## typecheck and offline tests (no B2 credentials)
	$(PNPM) run test:offline

test-live:        ## all tests, including real B2 and the Hub
	$(PNPM) test

install:          ## install b2-model-hosting globally from this checkout
	npm install --global .

demo:             ## upload the default model under PREFIX, then run one inference and print the manifest
	@test -n "$(PREFIX)" || { echo "Usage: make demo PREFIX=<prefix>/"; exit 2; }
	$(CLI) upload --prefix "$(PREFIX)"
	$(PNPM) run demo --prefix "$(PREFIX)"

browser:          ## serve the browser example for the revision under PREFIX
	@test -n "$(PREFIX)" || { echo "Usage: make browser PREFIX=<prefix>/"; exit 2; }
	$(CLI) browser --prefix "$(PREFIX)"

clean-b2:         ## delete the default revision under PREFIX from B2
	@test -n "$(PREFIX)" || { echo "Usage: make clean-b2 PREFIX=<prefix>/"; exit 2; }
	$(CLI) remove --prefix "$(PREFIX)"
