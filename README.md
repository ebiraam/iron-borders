# Iron Borders

A real-time strategy game for the browser, in the style of the 90s classics. Build a base, collect supplies, raise an army and destroy every enemy building. Play with friends on PCs and phones.

![An Iron Borders battlefield](images/battle.png)

## Features

- **Five nations**, each with its own unit or power:

  | Nation | Special |
  |---|---|
  | Valoria | Stealth bomber and drone scan |
  | Drakmar | Twin tank and rocket barrage |
  | Zhen-Kai | Hacker, and cheaper soldiers that arrive in pairs |
  | Eisenwald | Long-range tank destroyer, and vehicles that repair themselves |
  | Solmara | Storm mech that walks or flies, and a shield dome |

- **Three maps:** Desert Crossing, Frozen River and Ruined City.
- **Land and air:** soldiers, tanks, artillery, helicopters and fighter jets.
- **More to fight over:** oil derricks, supply crates, upgrades, fog of war and a missile silo.
- **Made for groups:** teams, chat, map pings, sending supplies, and 60 seconds to come back if your connection drops.
- **PC and phone:** mouse and keyboard or touch controls.
- **Everything made by code:** the pixel art and sounds use no image or audio files.

## Play

Click **Code > Download ZIP** on this page and unzip it. Then choose:

- **Practice alone:** open `index.html` in a modern browser and press **Practice**.
- **Same Wi-Fi, phones too:** install [Python 3](https://www.python.org/downloads/) and double-click **Play with phones.bat**. It shows the address to open on the other devices. Use this only on a network you trust.
- **Over the internet:** see below.

## Play online

Online play uses a temporary [Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/), so nobody needs an account or router settings. Only the host needs this setup (Windows):

1. Install [Python 3](https://www.python.org/downloads/) and tick **Add python.exe to PATH**.
2. Download `cloudflared-windows-amd64.exe` from [Cloudflare's releases](https://github.com/cloudflare/cloudflared/releases/latest), rename it to `cloudflared.exe` and put it in the `tools` folder.
3. Double-click **Play online.bat**. After up to a minute, the game opens in your browser.
4. Host a match and send your friends the link and the room code. They only have to open the link.

The link changes every time and stops working when you close the launcher window. While it is open, anyone who has the link can open the game, so share it only with people you want to play with. The launcher sends out only the game files, nothing else on your PC.

Without a launcher, matches use the public [PeerJS](https://peerjs.com/) service and direct connections between browsers. In that mode, the host and the other players can see each other's IP address.

## How to win

1. Build a power plant, then a supply center and a barracks. More supply trucks bring more money.
2. Keep more power than you use, or production slows down and turrets stop.
3. Capture oil derricks with engineers for extra income.
4. Pick the right units: rocket soldiers stop tanks and aircraft, riflemen and snipers stop rocket soldiers, and tanks drive over riflemen.
5. Destroy every building of the other teams. Walls and oil derricks do not count.

The full guide to every unit and building is in the game, under **How to play**.

## Controls

| PC | Action |
|---|---|
| Left click or drag a box | Select units |
| Right click | Move, attack or capture |
| A, then click | Attack-move |
| S | Stop |
| E | Select all fighting units |
| Shift + 1-9, then 1-9 | Save and select a group |
| Space / H / Q | Go to your units / headquarters / last attack |
| Arrow keys, mouse wheel | Scroll and zoom |

On a phone: tap to select and give orders, drag to scroll, use two fingers to zoom, and hold then drag to select with a box.

## For developers

Plain JavaScript with no build step. The host's browser runs the battle in `js/sim.js` and sends the results to the other players. Units, buildings and prices are in `js/config.js`. `serve.py` is the launcher and uses only Python's standard library.

## Credits

Uses [PeerJS](https://peerjs.com/) under the MIT License. Its license is in the `lib` folder.

Made by [ebiraam](https://github.com/ebiraam) with help from [Claude](https://claude.com/claude-code), an AI assistant by Anthropic.
