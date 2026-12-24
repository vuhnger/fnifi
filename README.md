# Five Nights at Ifi

A horror game in the browser. The Christmas party at Ole-Johan Dahls hus is over and the empties are still there. Collect enough of them each night, feed the machine in the canteen and get out before the man on the bicycle finds you. Play alone or with up to four others.

**[Play it now](https://postcards-dialogue-symbol-reach.trycloudflare.com)** on a computer with a keyboard and mouse.

[![Pantemannen in a dark corridor with his neck bent and his mouth torn open](pictures/pantemannen.jpg)](https://github.com/vuhnger/fnifi/releases/download/v0.18.0/five-nights-at-ifi.mp4)

[Watch the trailer](https://github.com/vuhnger/fnifi/releases/download/v0.18.0/five-nights-at-ifi.mp4), with headphones.

## How to play

Find bottles, carry up to six at a time to the machine in the canteen, and leave through the main entrance when it has enough. The arrow at the top always points to what to do next.

Pantemannen arrives on his bicycle soon after you do. When you hear it, turn off the flashlight and get in a locker before he sees you. Running, jumping and feeding the machine make noise, and he follows noise. A thrown bottle sends him somewhere else, also when he has lost sight of you in a chase.

At six, after eight minutes, he stops waiting and starts hunting. He finds you more often and comes faster the longer you stay, so lead him away with a bottle while the others get out.

Friends on the same team can split up for tasks that pay in bottles, such as holding every power switch at once or reading a door code over the radio. Hold E to help up someone who is down.

| Key | |
| --- | --- |
| W A S D | Walk |
| Shift | Run |
| Space | Jump |
| C | Crouch |
| E or left click | Use, or hold to work |
| F | Flashlight |
| Q or right click | Throw a bottle |
| Z X V B | Call out to the others |
| R | Read the code over the radio |

## How to win

Survive five nights. A night is won when at least one of you gets out with the machine fed. The number of bottles grows with every night and every player.

On the fifth night he does not let you leave, and you have to beat him: close the switches to blow the lights, keep your flashlights on him together, lure him behind the shutters, and decide what to do with the last bottle.

<details>
<summary>What happens after that (spoiler)</summary>

It is past six and the doors are still locked. The Surgeon charges, sets traps, and nobody who dies tonight wakes up again. Turn on the power, answer the telephone, knock the tools out of his hands with bottles, and run for the main entrance.

![The Surgeon reaching for the player](pictures/surgeon.jpg)

</details>

## What is in the building

<table>
<tr>
<td width="50%"><img src="pictures/canteen.jpg" alt=""><br>The canteen, where the machine is.</td>
<td width="50%"><img src="pictures/bridge-floor.jpg" alt=""><br>The second floor.</td>
</tr>
<tr>
<td width="50%"><img src="pictures/archive.jpg" alt=""><br>The archive under the library.</td>
<td width="50%"><img src="pictures/mourner.jpg" alt=""><br>They only move when nobody is looking.</td>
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
<td width="50%"><img src="pictures/planets.jpg" alt=""><br>Four planets, each with an IN1020 task and a reward.</td>
</tr>
<tr>
<td width="50%"><img src="pictures/hot-tub.jpg" alt=""><br>The hot tub in the tower.</td>
<td width="50%"><img src="pictures/memes.jpg" alt=""><br>The student societies' office on the third floor.</td>
</tr>
<tr>
<td width="50%"><img src="pictures/microwave.jpg" alt=""><br>Microwave his socks and he comes to get them.</td>
<td width="50%"><img src="pictures/false-teammate.jpg" alt=""><br>That is not Bo.</td>
</tr>
<tr>
<td width="50%"><img src="pictures/look.jpg" alt=""><br>Everybody picks their own look.</td>
<td width="50%"><img src="pictures/helping-up.jpg" alt=""><br>Someone is down. Hold E.</td>
</tr>
</table>

## Run it yourself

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
