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

Run these on the machine that hosts it. A push to `main` changes nothing here. The first command gives the newest commit on `main` that passed CI a version number and ships it as soon as no co-op room is open, or after an hour. `MAX_WAIT_SECONDS=0` in front of it ships an urgent fix at once. The second goes back to the version before it at once, even if someone is playing. Both print the address.

```
deploy/release.sh v1.2.3
deploy/release.sh rollback
```
