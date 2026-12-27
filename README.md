# Five Nights at Ifi

A horror game in the browser. The Christmas party at Ole-Johan Dahls hus is over and the empties are still there. Collect enough of them each night, feed them to the bottle machines and get out before the man on the bicycle finds you. Play alone or with up to six others.

**[Play it now](https://fnifi.vuhnger.dev)** on a computer with a keyboard and mouse. If it runs slowly, turn on hardware acceleration in the browser. The options also have lighter graphics and a setting for less flashing and shaking.

[![Pantemannen in a dark corridor with his neck bent and his mouth torn open](pictures/pantemannen.jpg)](https://github.com/vuhnger/fnifi/releases/download/v0.73.1/five-nights-at-ifi.mp4)

[Watch the trailer](https://github.com/vuhnger/fnifi/releases/download/v0.73.1/five-nights-at-ifi.mp4), with headphones.

## How to play

Find bottles, carry up to six at a time to the machines they belong in, and leave through the main entrance when you have returned enough. There are four machines, one of them in the tower, and the screen shows where each bottle goes. The money from the bottles is shared, and the vending machines sell energy drinks, batteries and MacBooks for it. The top of the screen always says what to do next, and an arrow points the way when there is one.

Pantemannen arrives on his bicycle soon after you do. When you hear it, turn off the flashlight and get in a locker before he sees you. Running, jumping and feeding a machine make noise, and he follows noise. A thrown bottle sends him somewhere else, also when he has lost sight of you in a chase.

Every bottle you return makes him angrier: faster, sharper and never far away. At six, after nine minutes, he stops waiting and starts hunting. He finds you more often and comes faster the longer you stay, so lead him away with a bottle while the others get out.

Friends on the same team can split up for tasks that charge the flashlights and keep him away for a minute, such as throwing power switches at opposite ends of the building or reading a door code over the radio. Hold E to help up someone who is down. If nobody gets there within a minute, they drop their bottles and wake up by the entrance a minute later, unless everyone else is gone too.

| Key | |
| --- | --- |
| W A S D | Walk |
| Shift | Run |
| Space | Jump |
| C | Crouch |
| E or left click | Use, or hold to work |
| F | Flashlight |
| Q or right click | Throw a bottle, or use the item in your hand |
| Scroll or 1 to 5 | Change what you hold |
| Z X V B | Call out to the others |
| R | Read the code over the radio |
| G | Hold, point and let go to make a gesture |

You can change the keys in the menu.

## How to win

Survive five nights. A night is won when at least one of you gets out with enough bottles returned. The number of bottles grows with every player, and the building gets worse every night.

<details>
<summary>How it ends (spoiler)</summary>

On the fifth night he does not let you leave, and you have to beat him: close the switches to blow the lights, keep your flashlights on him together, lure him behind the shutters, and decide what to do with the last bottle.

On the sixth night it is past six and the doors are still locked. The Surgeon charges, sets traps, and nobody who dies tonight wakes up again. Turn on the power, answer the telephone, knock the tools out of his hands with bottles, and run for the main entrance.

Then the bottles are back, and so is somebody in the collector's coat. The seventh night is a bottle night like the first five, only worse: he is faster, the power goes three times, and there are three objectives to do before morning.

On the eighth night they are both on shift. Pantemannen comes to light and noise, the Surgeon comes to whoever is alone, and they never go for the same person at once. Get the lights back, finish the round, hit Pantemannen beside the Surgeon so that he is mended instead of you, lock him in, and run. Whoever dies wakes up when the others finish the part they are on.

![The Surgeon reaching for the player](pictures/surgeon.jpg)

</details>

## What is in the building

<table>
<tr>
<td width="50%"><img src="pictures/canteen.jpg" alt=""><br>The canteen, with one of the machines.</td>
<td width="50%"><img src="pictures/bridge-floor.jpg" alt=""><br>The second floor.</td>
</tr>
<tr>
<td width="50%"><img src="pictures/archive.jpg" alt=""><br>The archive under the library.</td>
<td width="50%"><img src="pictures/mourner.jpg" alt=""><br>A statue in the corridor.</td>
</tr>
<tr>
<td width="50%"><img src="pictures/escape.jpg" alt=""><br>Escape, the student pub in the basement.</td>
<td width="50%"><img src="pictures/penguin.jpg" alt=""><br>Somebody let penguins into the bar.</td>
</tr>
<tr>
<td width="50%"><img src="pictures/pond.jpg" alt=""><br>The pond outside the canteen, on a bad night.</td>
<td width="50%"><img src="pictures/lecture.jpg" alt=""><br>A lecture that never ended.</td>
</tr>
<tr>
<td width="50%"><img src="pictures/portal.jpg" alt=""><br>A meeting room that leads somewhere else.</td>
<td width="50%"><img src="pictures/planets.jpg" alt=""><br>Four planets, each with an IN1020 task and a reward. Mars pays two bottles once, and the others help for the whole run.</td>
</tr>
<tr>
<td width="50%"><img src="pictures/hot-tub.jpg" alt=""><br>The hot tub in the tower.</td>
<td width="50%"><img src="pictures/memes.jpg" alt=""><br>The wall in the student societies' office on the third floor.</td>
</tr>
<tr>
<td width="50%"><img src="pictures/microwave.jpg" alt=""><br>The microwave in the canteen.</td>
<td width="50%"><img src="pictures/false-teammate.jpg" alt=""><br>Bo.</td>
</tr>
<tr>
<td width="50%"><img src="pictures/look.jpg" alt=""><br>Everybody picks their own look.</td>
<td width="50%"><img src="pictures/helping-up.jpg" alt=""><br>Someone is down. Hold E.</td>
</tr>
</table>

## Run it yourself

You need Node 24 and pnpm.

```
pnpm install
pnpm build
pnpm start
```

Then open http://localhost:8787.

To work on the game, run `pnpm dev:server` and `pnpm dev` in two terminals and open http://localhost:5173. Run `pnpm check` before you push. [AGENTS.md](AGENTS.md) explains the code and the rules for changing it.

## Public game

Run these on the machine that hosts it. A push to `main` changes nothing here. The first command gives the newest commit on `main` that passed CI a version number and ships it as soon as no co-op room is open, or after an hour. `MAX_WAIT_SECONDS=0` in front of it ships an urgent fix at once. The second goes back to the version before it at once, even if someone is playing. Both print the address.

```
deploy/release.sh v1.2.3
deploy/release.sh rollback
```

## Credits

The floor plans, characters, textures, map data and recordings come from others. [LICENSES.txt](LICENSES.txt) lists them all. Pantemannen is fictional.
