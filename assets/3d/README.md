# Bluff 3D assets

![Overhead render of four players in the After Hours bar](preview.jpg)

The preview combines the venue with the bear, panther, fox and raccoon. It is a render of the exported assets. The game now builds its bar from the models in `incoming`. This first venue only supplies the piano and the brick and wood surfaces.

## Venue

[After Hours](venue/after-hours.glb) includes the wood table and four chairs, a brick bar, stocked shelves, a neon sign, a background patron, and a stage with an upright piano and guitarist. It includes FirstPerson and Overhead cameras. Lighting varies by viewer. The preview uses additional fill and shadows.

The [venue folder](venue) also contains individual exports of the worn card table, tavern chair, lounge chair, deck, sign and stage with the side table. The stage is silent.

## Cast

Each [character GLB](characters) contains a seated figure and a fan of five card backs. The units are meters, with Y up and the seated player facing +Z. Place the feet at floor level. The seat height is about 0.48 m and the table surface is at 0.78 m.

The nine clips use node transforms on articulated parts. They are Breathing, Glance, Throw, Slam, Point, Peace, Up, Down and Finger. Throw and Slam animate the player. Card flight is separate in the game. The HeldCards node can be hidden when using a different hand.

## Sources

The heads use adapted [Mint CC0 models](https://mint.gg/free-3d-models). These first figures are no longer used in the game. Clothing, articulated bodies, props and the venue were assembled for Bluff. Three.js licensing is in [the vendor folder](../../public/vendor/three-LICENSE.txt).

- [african-lioness](https://mint.gg/free-3d-models/african-lioness)
- [barn-owl](https://mint.gg/free-3d-models/barn-owl)
- [bighorn-sheep](https://mint.gg/free-3d-models/bighorn-sheep)
- [black-leopard](https://mint.gg/free-3d-models/black-leopard)
- [common-raven](https://mint.gg/free-3d-models/common-raven)
- [deer](https://mint.gg/free-3d-models/deer)
- [grizzly-bear](https://mint.gg/free-3d-models/grizzly-bear)
- [raccoon](https://mint.gg/free-3d-models/raccoon)
- [red-fox](https://mint.gg/free-3d-models/red-fox)
- [snow-leopard](https://mint.gg/free-3d-models/snow-leopard)
- [south-asian-woman-head](https://mint.gg/free-3d-models/south-asian-woman-head)
- [white-pet-rabbit](https://mint.gg/free-3d-models/white-pet-rabbit)
- [zebra](https://mint.gg/free-3d-models/zebra)
