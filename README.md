# Five Nights at Ifi

A horror game in the browser. The Christmas party at Ole-Johan Dahls hus is over and the empties are still there. Collect enough of them each night, feed the machine in the canteen and get out before the man on the bicycle finds you. Play alone or with up to three others.

**[Play it now](https://postcards-dialogue-symbol-reach.trycloudflare.com)** on a computer with a keyboard and mouse.

To run it yourself:

```
pnpm install
pnpm build
pnpm start
```

Then open http://localhost:8787.

## Public game

Run these on the machine that hosts it. The first ships the newest commit on `main` that passed CI, the second goes back to the version before it. Both print the address, and both end the games in progress.

```
deploy/release.sh
deploy/release.sh rollback
```
