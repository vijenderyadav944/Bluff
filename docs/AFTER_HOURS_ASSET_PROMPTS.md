# After Hours asset prompts

Prompts for every asset still needed for [the After Hours plan](AFTER_HOURS_IMPLEMENTATION_PLAN.md), plus fixes for what we already have. Based on renders of all 13 characters, the venue and a live practice game at commit `b2d5e72`.

## Start here

1. **Make the Fox first and send only that.** I will rig it into the game and check the face, hands, sitting pose and card throw. If something in the recipe is wrong, we fix it once instead of thirteen times.
2. Then make everything marked **batch 1**. That is enough for the first milestone: four characters at the table with sound.
3. Then batch 2, then batch 3.

| Batch | What to generate |
| --- | --- |
| 0 | Fox |
| 1 | Bear, Rabbit, Meera, tavern chair, pendant lamp, tabletop texture, card back, core sounds, room ambience |
| 2 | Other nine characters, three background characters, bar furniture, bottles and glasses, wall and floor textures, posters, music, remaining sounds |
| 3 | Voice lines, court cards, jukebox, neon hum |

## What is wrong with the current assets

### Characters

The 2D cast art in `public/art` is strong. The 3D cast does not look like the same characters. These problems are built into the models, so I recommend replacing them rather than repairing them.

| Problem | Where | Fix |
| --- | --- | --- |
| Every character shares one mannequin body | All 13 | New full-body models made from the 2D art |
| Eyes and brows are separate pieces sitting on top of the face, so everyone looks angry and glued-on | All 13 | Eyes sculpted into the face. I animate lids and brows on the new mesh |
| Head and body do not match in colour or pattern | Bear, Ram, Lioness and Doe have orange bodies. Zebra has no body stripes. Snow leopard has no body spots | One continuous fur texture |
| Neck is a plain tube | Raccoon, Ram, Doe and Meera are the worst | Neck modelled as part of the body |
| Loose leftover geometry around the head | Bear jaw, Zebra and Doe neck, Lioness nape, Meera braid | Gone with the new models |
| Blue patch on the forehead | Doe | Clean fur, stated in the prompt |
| Ears cut through the cap | Raccoon, Bear | No caps on the base models |
| Stray gold stud on the throat | Fox | Gone with the new model |
| Face and body are different skin tones | Meera | One continuous skin surface |
| Fingers lie on top of the cards instead of holding them | All 13 | Separate fingers with bones, so I can pose a real grip |
| Clothes differ from the picker art | Fox, Bear and Panther most clearly | Prompts below follow the 2D art |

### Bar and table

| Problem | Fix | Who |
| --- | --- | --- |
| Wall, floor, table and chairs are all the same red-orange, so nothing stands out | Browner textures below, plus warm table light against cooler shadows | You: textures. Me: lighting |
| Chairs, counter and shelves are plain boxes | New models below | You |
| Ceiling is open black space above the beams | Ceiling texture below, and I build the surface | Both |
| Table is empty | Glasses, ashtray, candle | You |
| The musician is the playable Ram and the patron is the playable Owl | Three new background characters | You |
| The deck is 11 cm tall, about seven times too thick | Rebuild in code | Me |
| 925 separate draw calls for the room, against a target under 250 | Merge and instance | Me |
| The live lounge has better lamps, booths and shelves than the new bar | Keep the brick and wood bar, and bring in the amber sconces, leather booth and lit shelves | Both |

**Keep as they are:** the piano, the guitar, the neon sign, the table shape, the home screen art, the five gesture icons and all 2D portraits except Meera's.

### Sound

There is no audio in the project at all. Everything in the sound section is new.

## Rules for every 3D file

- **Format:** GLB with textures included. Send the original export, uncompressed. I do the size reduction.
- **Textures:** PBR (base colour, roughness, normal), 2048 × 2048. No shadows or highlights painted into the base colour.
- **Detail:** about 30,000 to 50,000 triangles for a character and under 10,000 for a prop. Higher is fine if the tool cannot go lower.
- **Licence:** use a plan that allows commercial use, and note which tool made each file.
- **Where to put them:** `assets/3d/incoming/` for models, `assets/textures/incoming/` for textures and images, `assets/audio/incoming/` for sound. Use the file names given here.

## 1. Characters

### Steps for each character

1. **Make the front image.** Use an image generator that accepts reference images. Attach the two reference files listed and paste the character's prompt.
2. **Make the back image** in the same chat with this prompt:

```text
The same character in exactly the same outfit, pose, scale, lighting and plain light grey background, seen directly from behind. Nothing else changes.
```

3. **Turn it into 3D.** Use an image-to-3D tool with both images. Turn on PBR textures, A-pose and symmetry if it has them. If it takes text too, paste this:

```text
Stylised anthropomorphic character standing in a symmetrical A-pose. Clean single body mesh. Arms fully separated from the torso, legs separated from each other, five separate fingers on each hand. Eyes set naturally inside sculpted eye sockets with visible upper and lower lids. Mouth closed. Neck flows continuously into head and shoulders. Even, unlit base colour texture.
```

4. **Rig it.** Upload the model to Mixamo and pick the **Standard Skeleton (65)**, which includes finger bones. Download as FBX with skin. The gestures need fingers, so a rig without finger bones will not work.
5. **Send both files:** the original GLB and the rigged FBX. Mixamo often drops texture maps, so I need the GLB as well.

### Check before you send it

- Five separate fingers on both hands, none fused
- A clear gap between the arms and the body
- Both eyes level, looking forward, with visible lids
- Mouth closed
- No shadow painted under the chin or arms
- Fur or skin colour matches between head, hands and legs

You do **not** need to generate expressions, cards, seated poses or card throws. I build those on the rigged model, using the existing `angry` art as the guide.

### Raccoon · batch 2

**Files:** `00-raccoon.glb` and `00-raccoon-rigged.fbx`
**Attach:** `public/art/player0.webp` and `public/art/relaxed0.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic raccoon man, lean and sly, grey fur, dark eye mask clearly separate from amber eyes, ringed-tail species but NO tail in this model.
Outfit: cream dress shirt with rolled sleeves, burgundy brocade waistcoat, loosened black tie, gold watch chain, dark grey trousers, brown leather lace-up shoes.
No hat. I will need the cap as its own model later if you want it. The skirt ends just above the knee, and the legs are clearly separated below the hem.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Fox · batch 0

**Files:** `01-fox.glb` and `01-fox-rigged.fbx`
**Attach:** `public/art/player1.webp` and `public/art/relaxed1.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic red fox woman, poised and amused, orange fur with white muzzle and throat, green eyes, shoulder-length auburn wavy hair tucked behind the shoulders.
Outfit: fitted plum trouser suit, cream silk neck scarf, small gold ear studs, plum low-heeled shoes.
NO tail in this model.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Bear · batch 1

**Files:** `02-bear.glb` and `02-bear-rigged.fbx`
**Attach:** `public/art/player2.webp` and `public/art/relaxed2.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic brown bear man, very broad and heavy, thick neck flowing into the shoulders, small amber eyes under a heavy brow.
Outfit: cream work shirt with rolled sleeves, brown leather braces, brown wool trousers, heavy brown boots.
No cap on the head. Keep both round ears whole. Forearms must be the same brown fur as the head.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Raven · batch 2

**Files:** `03-raven.glb` and `03-raven-rigged.fbx`
**Attach:** `public/art/player3.webp` and `public/art/relaxed3.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic raven man, thin and upright, glossy blue-black feathers, strong black beak pointing slightly down, sharp amber eyes.
Outfit: charcoal three-piece dinner suit, white shirt, dark tie, small brass lapel pin, black oxford shoes.
Human-shaped hands with short dark feathering, five separate fingers. No wings, no monocle.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Snow leopard · batch 2

**Files:** `04-leopard.glb` and `04-leopard-rigged.fbx`
**Attach:** `public/art/player4.webp` and `public/art/relaxed4.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic snow leopard woman, elegant and watchful, pale grey fur with dark rosettes on the head, neck, arms, hands AND legs, green eyes.
Outfit: garnet cocktail dress with short off-shoulder sleeves, pearl necklace, pearl ear studs, dark red low heels.
NO tail in this model. The skirt ends just above the knee, and the legs are clearly separated below the hem.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Ram · batch 2

**Files:** `05-ram.glb` and `05-ram-rigged.fbx`
**Attach:** `public/art/player5.webp` and `public/art/relaxed5.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic bighorn ram man, solid and proud, tan fur, large curled horns held close to the head so they stay inside shoulder width, amber eyes.
Outfit: navy pinstripe three-piece suit, white shirt, loosened burgundy tie, gold signet ring, brown brogues.
Horns must not touch the shoulders.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Owl · batch 2

**Files:** `06-owl.glb` and `06-owl-rigged.fbx`
**Attach:** `public/art/player6.webp` and `public/art/relaxed6.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic great horned owl man, stout and deliberate, layered brown and cream feathers, large round amber eyes with clearly visible round pupils, short hooked beak.
Outfit: tobacco-brown tweed suit with waistcoat, dark bow tie, white pocket square, brown shoes.
Human-shaped hands with short feathering, five separate fingers. No wings.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Panther · batch 2

**Files:** `07-panther.glb` and `07-panther-rigged.fbx`
**Attach:** `public/art/player7.webp` and `public/art/relaxed7.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic black panther man, sleek and athletic, near-black fur with faint rosettes and visible facial planes, yellow eyes.
Outfit: dark aubergine pinstripe suit, open-collar black shirt, slim gold chain lying flat on the chest, gold ring, black shoes.
NO tail in this model. Keep the fur dark charcoal, not pure black, so the face stays readable.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Rabbit · batch 1

**Files:** `08-rabbit.glb` and `08-rabbit-rigged.fbx`
**Attach:** `public/art/player8.webp` and `public/art/relaxed8.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic white rabbit woman, soft rounded cheeks, violet eyes, two long ears, both whole and unclipped, one relaxed to the side.
Outfit: sapphire sequinned one-shoulder cocktail dress, blue stone drop earrings, silver low heels.
Ears must not touch the shoulders. The skirt ends just above the knee, and the legs are clearly separated below the hem.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Lioness · batch 2

**Files:** `09-lioness.glb` and `09-lioness-rigged.fbx`
**Attach:** `public/art/player9.webp` and `public/art/relaxed9.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic lioness woman, regal, golden fur, strong continuous jawline, amber eyes, golden wavy hair swept behind the shoulders.
Outfit: oxblood one-shoulder cocktail dress, thick gold necklace, gold ear studs, dark red low heels.
NO tail in this model. The skirt ends just above the knee, and the legs are clearly separated below the hem.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Zebra · batch 2

**Files:** `10-zebra.glb` and `10-zebra-rigged.fbx`
**Attach:** `public/art/player10.webp` and `public/art/relaxed10.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic zebra woman, cool and sceptical, black and white stripes running continuously over the face, neck, arms, hands AND legs, slightly shortened muzzle, brown eyes, short swept mane.
Outfit: silver sequinned halter cocktail dress with black piping, gold hoop earrings, silver low heels.
Stripes must line up across the neck. The skirt ends just above the knee, and the legs are clearly separated below the hem.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Doe · batch 2

**Files:** `11-doe.glb` and `11-doe-rigged.fbx`
**Attach:** `public/art/player11.webp` and `public/art/relaxed11.webp`

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an anthropomorphic doe woman, gentle and curious, warm brown fur with small white spots on the shoulders, large dark brown eyes, big upright ears, dark brown wavy hair behind the shoulders.
Outfit: plum asymmetrical cocktail dress, silver choker, violet drop earrings, plum low heels.
Forehead must be clean brown fur. The skirt ends just above the knee, and the legs are clearly separated below the hem.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Meera · batch 1

**Files:** `12-meera.glb` and `12-meera-rigged.fbx`
**Attach:** `public/art/player12.webp` cropped to the head only. The outfit in that image is not the one we want.

```text
Full-body character reference for 3D modelling. The attached images show the character: keep the same face, colours and personality.

Character: an original adult Indian woman in her early thirties, warm brown skin, confident and playful expression, dark brown eyes, small red bindi, long black hair in a single braid hanging straight down the back. She must not resemble any real person.
Outfit: ruby red knee-length evening dress with wide shoulder straps and a modest neckline, gold jhumka earrings, thin gold bangles, gold low heels.
Jaw, neck and shoulders are one continuous skin surface in one skin tone. The braid does not touch the shoulders. The skirt ends just above the knee, and the legs are clearly separated below the hem.

Pose: standing upright in a symmetrical A-pose, facing the camera directly. Arms straight and held about 45 degrees away from the body, not touching the torso. Palms facing down, five separate fingers on each hand, slightly spread. Feet shoulder-width apart, both shoes fully visible. Head level. Neutral expression, mouth closed, both eyes open and looking straight ahead.

Proportions: stylised adult human body, about 5.5 heads tall, head slightly enlarged.
Style: hand-painted stylised realism, like a high-end animated film. Fur and cloth painted as broad readable shapes, not fine loose strands.
Lighting: flat, even studio light. No cast shadows, no rim light, no coloured light.
Framing: the whole figure from the top of the ears or horns to the soles, centred, with margin on every side. Front view with almost no perspective. Plain light grey background.

Do not include: playing cards, chair, table, weapons, cigarettes, text, logos, extra limbs, long floor-length fabric, loose dangling accessories.
```

### Tails · batch 2

Tails break automatic rigging, so they are separate models that I attach. Make one each for raccoon, fox, snow leopard, panther and lioness, named `tail-raccoon.glb` and so on.

```text
A single [ringed grey and black raccoon / bushy orange fox with white tip / thick spotted snow leopard / slim black panther / slim golden lioness with dark tuft] tail, isolated object, hanging in a gentle straight curve, stylised hand-painted fur in broad shapes, plain background, even light.
```

### Meera portraits · batch 2

Her current art does not match the evening look in the plan. Make these after her front image is approved, and attach that image each time. Save as 768 × 768 with a transparent background: `player12`, `angry12`, `seat12`, `glance`, `pout`, `scrunch`. Also attach `public/art/player1.webp` for style.

```text
The same adult woman in the same ruby evening dress, matching the painting style, warm rim light and crop of the second attached image. Waist-up portrait, holding a fan of playing cards with plain burgundy backs. Expression: [relaxed confident smile / furious glare with a clenched fist / sideways glance with a raised brow / playful pout / scrunched nose, amused]. Transparent background, no text.
```

For `seat12`, replace the crop and expression with: *full figure seated in a burgundy leather wingback chair, legs crossed, relaxed*, and attach `public/art/seat1.webp` instead.

### Background characters · batch 2

Same steps as the main cast, with no reference image to attach.

**Bartender** · `bg-bartender.glb` and `bg-bartender-rigged.fbx`

```text
Full-body character reference for 3D modelling. An anthropomorphic walrus man in his sixties, large and calm, grey-brown skin, thick whiskers, short tusks. Outfit: white shirt with sleeve garters, black waistcoat, long dark apron ending above the knee, black trousers and shoes.

Standing in a symmetrical A-pose facing the camera, arms straight and 45 degrees away from the body, palms down, five separate fingers on each hand, feet shoulder-width apart, neutral expression, mouth closed, eyes looking forward. Stylised adult human body, about 5.5 heads tall. Hand-painted stylised realism like a high-end animated film, fur and cloth in broad readable shapes. Flat even light, no shadows. Whole figure in frame, plain light grey background. No tail, no props, no text.
```

**Musician** · `bg-musician.glb` and `bg-musician-rigged.fbx`

```text
Full-body character reference for 3D modelling. An anthropomorphic basset hound man in his sixties, long ears, tired kind eyes. Outfit: crumpled brown jacket, open cream shirt, dark trousers, worn boots. No guitar and no hat.

Standing in a symmetrical A-pose facing the camera, arms straight and 45 degrees away from the body, palms down, five separate fingers on each hand, feet shoulder-width apart, neutral expression, mouth closed, eyes looking forward. Stylised adult human body, about 5.5 heads tall. Hand-painted stylised realism like a high-end animated film, fur and cloth in broad readable shapes. Flat even light, no shadows. Whole figure in frame, plain light grey background. No tail, no props, no text.
```

**Patron** · `bg-patron.glb` and `bg-patron-rigged.fbx`

```text
Full-body character reference for 3D modelling. An anthropomorphic badger man in his fifties, stocky, black and white striped face. Outfit: dark green cardigan over a grey shirt, brown trousers, brown shoes.

Standing in a symmetrical A-pose facing the camera, arms straight and 45 degrees away from the body, palms down, five separate fingers on each hand, feet shoulder-width apart, neutral expression, mouth closed, eyes looking forward. Stylised adult human body, about 5.5 heads tall. Hand-painted stylised realism like a high-end animated film, fur and cloth in broad readable shapes. Flat even light, no shadows. Whole figure in frame, plain light grey background. No tail, no props, no text.
```

## 2. Furniture and props

Make an image first, then convert it to 3D, or paste straight into a text-to-3D tool. Sizes are in metres, width × height × depth. If the tool ignores size, I scale it.

### Tavern chair · batch 1

**File:** `prop-tavern-chair.glb` · **Size:** 0.55 × 1.05 × 0.60, seat top at 0.48
Replaces the box-shaped chair. Armrests would block the elbows.

```text
A worn tavern dining chair, no armrests. Dark walnut frame with rounded, slightly bowed legs, curved backrest with a padded oxblood leather panel, padded oxblood leather seat, small brass nail heads along the edges. Scuffed wood on the legs, creased leather. Single isolated object, three-quarter view, whole object in frame, plain light grey background, flat even light with no cast shadow. Hand-painted stylised realism, slightly exaggerated chunky shapes, clean closed geometry. No people, no text.
```

### Table pendant lamp · batch 1

**File:** `prop-pendant-lamp.glb` · **Size:** 0.75 wide × 0.40 high
I add the light, glow and cable in code.

```text
A wide 1930s billiard-style pendant lamp. Dark bottle-green enamel dome outside, warm white enamel inside, aged brass rim and cap, short brass stem on top. No bulb glow, no light beam, no long cable. Single isolated object, three-quarter view, whole object in frame, plain light grey background, flat even light with no cast shadow. Hand-painted stylised realism, slightly exaggerated chunky shapes, clean closed geometry. No people, no text.
```

### Back bar · batch 2

**File:** `prop-back-bar.glb` · **Size:** 3.6 × 2.6 × 0.45
I place the bottles and backlight.

```text
An art deco back-bar cabinet for a small old bar. Dark walnut with stepped side columns, three open shelves, a tall aged mirror panel behind the shelves, brass trim lines, closed cupboards at the bottom. Shelves completely empty. Single isolated object, three-quarter view, whole object in frame, plain light grey background, flat even light with no cast shadow. Hand-painted stylised realism, slightly exaggerated chunky shapes, clean closed geometry. No people, no text.
```

### Bar counter · batch 2

**File:** `prop-bar-counter.glb` · **Size:** 3.6 × 1.10 × 0.70

```text
A straight bar counter. Dark walnut front with vertical fluted panels, thick worn wooden top with rounded edge, brass foot rail near the floor. Nothing on top. Single isolated object, three-quarter view, whole object in frame, plain light grey background, flat even light with no cast shadow. Hand-painted stylised realism, slightly exaggerated chunky shapes, clean closed geometry. No people, no text.
```

### Bar stool · batch 2

**File:** `prop-bar-stool.glb` · **Size:** 0.40 × 0.75 × 0.40

```text
A round bar stool with a padded oxblood leather seat, brass ring around the seat, turned dark wood legs and a brass footrest ring. Single isolated object, three-quarter view, whole object in frame, plain light grey background, flat even light with no cast shadow. Hand-painted stylised realism, slightly exaggerated chunky shapes, clean closed geometry. No people, no text.
```

### Corner booth · batch 2

**File:** `prop-booth.glb` · **Size:** 1.8 × 1.15 × 0.75
Brings over the best part of the current live lounge.

```text
A straight bar booth bench. Deep-buttoned oxblood leather back, plain leather seat, dark walnut base and end panels, worn edges. Single isolated object, three-quarter view, whole object in frame, plain light grey background, flat even light with no cast shadow. Hand-painted stylised realism, slightly exaggerated chunky shapes, clean closed geometry. No people, no text.
```

### Wall sconce · batch 2

**File:** `prop-wall-sconce.glb` · **Size:** 0.22 × 0.55 × 0.15
Matches the lamps in the cover art.

```text
An art deco wall sconce with frosted amber glass panels in a stepped aged-brass frame. Glass is unlit. Single isolated object, three-quarter view, whole object in frame, plain light grey background, flat even light with no cast shadow. Hand-painted stylised realism, slightly exaggerated chunky shapes, clean closed geometry. No people, no text.
```

### Entrance door · batch 2

**File:** `prop-entrance-door.glb` · **Size:** 1.0 × 2.2 × 0.15
The opening shot starts here. Send door and frame as separate parts if the tool allows it.

```text
A heavy old bar entrance door with its frame. Dark green painted wood, chipped paint, frosted glass upper panel with no text, brass handle and kick plate. Door closed. Single isolated object, three-quarter view, whole object in frame, plain light grey background, flat even light with no cast shadow. Hand-painted stylised realism, slightly exaggerated chunky shapes, clean closed geometry. No people, no text.
```

### Jukebox · batch 3

**File:** `prop-jukebox.glb` · **Size:** 0.85 × 1.50 × 0.65

```text
A vintage 1940s style arched jukebox, original design. Dark wood body, brass trim, coloured glass tubes around the arch, unlit, no brand name and no text. Single isolated object, three-quarter view, whole object in frame, plain light grey background, flat even light with no cast shadow. Hand-painted stylised realism, slightly exaggerated chunky shapes, clean closed geometry. No people, no text.
```

### Small items · batch 2

Generate each one separately. Start with the line from the table, then add this ending:

```text
Single isolated object, whole object in frame, plain light grey background, flat even light with no cast shadow. Hand-painted stylised realism, slightly chunky shapes, clean closed geometry. No text and no brand.
```

| File | Prompt line |
| --- | --- |
| `bottle-whiskey.glb` | Square-shouldered whiskey bottle, amber glass, cork stopper, blank cream label. |
| `bottle-wine.glb` | Tall dark green wine bottle, blank cream label, dark red wax seal. |
| `bottle-gin.glb` | Round squat clear-blue gin bottle, glass stopper, blank label. |
| `bottle-decanter.glb` | Cut-crystal decanter with a ball stopper, half full of dark amber liquid. |
| `glass-rocks.glb` | Heavy rocks glass with a finger of amber whiskey and one large ice cube. |
| `glass-beer.glb` | Dimpled glass beer mug, two-thirds full, thin foam. |
| `clutter-ashtray.glb` | Heavy cut-glass ashtray, empty, slightly dirty. |
| `clutter-candle.glb` | Short candle in a ribbed red glass holder, unlit, melted wax. |
| `clutter-nuts.glb` | Small dented brass bowl of peanuts. |

## 3. Textures

Square, 2048 × 2048 PNG. If the tool can make roughness and normal maps, include them as `-rough` and `-normal`. If not, send the colour image and I derive them.

**`tex-tabletop.png`** · batch 1 · Whole tabletop, not tileable

```text
Top-down photo-scan style texture of an old bar table surface. Wide dark walnut planks running left to right, desaturated brown rather than red or orange, satin varnish worn through toward the centre, faint glass rings, fine scratches, a few small burn marks near the edges. Fills the whole square edge to edge. Viewed perfectly straight on, evenly lit, no shadows, no highlights, no vignette, no objects, no text.
```

**`tex-floor.png`** · batch 2 · Seamless tile

```text
Seamless tileable old bar floorboards, narrow dark brown oak planks, dusty grey wear in the gaps, dull finish, subtle colour variation between boards. Viewed perfectly straight on, evenly lit, no shadows, no highlights, no vignette, no objects, no text.
```

**`tex-brick.png`** · batch 2 · Seamless tile

```text
Seamless tileable old brick wall, mixed deep brown, umber and muted red bricks, soot-darkened, crumbling light grey mortar, a few chipped bricks. Low saturation. Viewed perfectly straight on, evenly lit, no shadows, no highlights, no vignette, no objects, no text.
```

**`tex-panelling.png`** · batch 2 · Seamless horizontally

```text
Horizontally tileable dark walnut wall panelling for the lower half of a wall, simple rectangular raised panels, top rail and skirting board, worn varnish. Viewed perfectly straight on, evenly lit, no shadows, no highlights, no vignette, no objects, no text.
```

**`tex-ceiling.png`** · batch 2 · Seamless tile

```text
Seamless tileable pressed-tin ceiling, art deco square pattern, painted dark brown, smoke-stained, slight rust at the seams. Viewed perfectly straight on, evenly lit, no shadows, no highlights, no vignette, no objects, no text.
```

**`tex-leather.png`** · batch 2 · Seamless tile

```text
Seamless tileable aged oxblood leather, fine creases, slightly lighter worn areas, no stitching and no buttons. Viewed perfectly straight on, evenly lit, no shadows, no highlights, no vignette, no objects, no text.
```

## 4. Cards and wall art

**`card-back.png`** · batch 1 · 1024 × 1440. The current back is only 256 × 360 and blurs up close.

```text
Playing card back design, flat vector-like artwork, perfectly symmetrical when rotated 180 degrees. Deep burgundy background, aged gold art deco linework, a fan motif in the centre around a small spade, thin gold double border, narrow cream outer edge. Portrait 5:7 ratio, fills the whole image, straight-on, no perspective, no shadow, no text.
```

**Court cards** · batch 3 · 1024 × 1440 each, 12 files named `card-J-spades.png` and so on. Today the J, Q and K only show a large suit symbol. Attach the matching `player` portrait: Jack is the Fox, Queen is the Lioness, King is the Ram.

```text
Playing card court illustration, [Jack / Queen / King] of [spades / hearts / diamonds / clubs]. The attached character as a traditional double-ended court figure, mirrored top and bottom. Art deco linework, flat colours limited to burgundy, aged gold, black and cream. Cream background, thin gold inner frame. Leave the top-left and bottom-right corners empty. No letters, no numbers, no suit symbols.
```

**Posters** · batch 2 · 1024 × 1536, `poster-1.png` to `poster-4.png`

```text
Aged 1930s style bar poster, original design, screen-print texture, faded edges, burgundy, bottle green, cream and gold. Subject: [a grinning fox holding cards behind its back / an upright piano under a spotlight / a bear lifting a beer mug / a raven perched on a stack of poker chips]. Fills the whole image, straight-on, no frame, no text.
```

## 5. Sound

WAV or high-quality MP3, mono for effects and stereo for ambience and music. Make the number of takes listed, each slightly different, and name them `-1`, `-2` and so on.

| File | Batch | Takes | Length | Prompt |
| --- | --- | --- | --- | --- |
| `sfx-card-slide` | 1 | 4 | 0.4 s | One playing card sliding across a varnished wooden table, close microphone, dry, no room echo |
| `sfx-card-snap` | 1 | 4 | 0.3 s | One playing card snapped down on a wooden table, crisp and light, dry |
| `sfx-card-slam` | 1 | 3 | 0.6 s | A small packet of cards slammed onto a heavy wooden table by a hand, deep wooden thud with paper slap, dry |
| `sfx-card-flip` | 1 | 4 | 0.3 s | One playing card being flipped over, quick paper flick, dry |
| `sfx-deal` | 1 | 3 | 1.5 s | Fast dealing of several cards onto a wooden table, even rhythm, dry |
| `sfx-shuffle` | 1 | 2 | 2.5 s | Riffle shuffle and bridge of a deck of cards, close, dry |
| `sfx-pile-sweep` | 1 | 3 | 1.0 s | A large messy pile of cards swept across a wooden table and gathered up by two hands, dry |
| `sfx-table-tap` | 1 | 3 | 0.4 s | Two firm knuckle taps on a heavy wooden table, dry |
| `sfx-reveal-sting` | 1 | 2 | 1.5 s | Short tense reveal sound, a low upright bass pluck and a soft brushed cymbal swell, no melody |
| `sfx-win` | 1 | 1 | 3 s | Short warm victory flourish on upright piano and upright bass, smoky bar jazz, ends cleanly |
| `sfx-chair-creak` | 2 | 4 | 0.8 s | Old wooden chair creaking as someone shifts their weight, dry |
| `sfx-cloth` | 2 | 4 | 0.6 s | Suit jacket fabric rustling as an arm moves, very close, dry |
| `sfx-glass` | 2 | 4 | 0.6 s | Whiskey glass set down on a wooden bar, small ice clink, dry |
| `sfx-door` | 2 | 1 | 2.5 s | Heavy old bar door opening with a small bell, then closing |
| `amb-room` | 1 | 1 | 60 s loop | Quiet late-night bar interior, low murmur of a few people far away with no understandable words, faint ventilation hum, occasional distant glass, no music, seamless loop |
| `amb-neon` | 3 | 1 | 10 s loop | Quiet buzzing hum of a neon sign with rare tiny flickers, seamless loop |

**Music** · batch 2 · two instrumental tracks, 2 to 3 minutes each, that loop cleanly

```text
music-table: Original instrumental, solo fingerpicked acoustic guitar playing slow, smoky late-night blues, 70 BPM, sparse, plenty of silence between phrases, intimate small-bar recording, no drums, no vocals, seamless loop.
```

```text
music-lobby: Original instrumental, relaxed upright piano and brushed drums with upright bass, noir bar jazz, 90 BPM, a little mischievous, no vocals, no solo that draws attention, seamless loop.
```

**Voice lines** · batch 3 · 13 characters × 5 lines, two takes each. Dry recording, no music, no echo. Use designed voices, not a clone of a real person. Name them `voice-fox-call-1`, using `pass`, `call`, `caught`, `wrong` and `win`.

| Character | Voice | Pass | Call | Caught lying | Wrong call | Win |
| --- | --- | --- | --- | --- | --- | --- |
| Raccoon | Male, 30s, quick and raspy, street-smart, talks out of the side of his mouth | I'll sit this one out. | Nah. Show me. | Okay, okay... you got me. | Huh. Could've sworn. | Pleasure robbing you all. |
| Fox | Female, 30s, low, silky, amused, unhurried | Not this time, darling. | Oh, that's adorable. Turn them over. | Well. That's embarrassing. | Hm. Honest. How dull. | You really should watch my eyes. |
| Bear | Male, 50s, very deep, slow, gravelly, few words | Pass. | Liar. | Grrh. Fine. | ...My mistake. | Good game. Drinks on you. |
| Raven | Male, 60s, dry, precise, slightly hoarse, formal | I decline. | I believe you are lying. | How careless of me. | Curious. I was certain. | As I foresaw. |
| Snow leopard | Female, 40s, cool, soft, faint aristocratic tone | I shall wait. | Show us, please. | You were watching. Good. | How disappointing. | Patience always wins. |
| Ram | Male, 40s, loud, blunt, businesslike | Not worth it. | I'm calling that! | Damn it all. | What? No. Count it again. | That is how it's done! |
| Owl | Male, 60s, warm, scholarly, slow | I'll think on it. | The numbers disagree with you. | Ah. A miscalculation. | Remarkable. You told the truth. | Simple arithmetic, my friends. |
| Panther | Male, 30s, very low, quiet, smooth | Skip me. | No. You didn't. | Tch. Lucky. | ...Alright. | Never saw me coming. |
| Rabbit | Female, 20s adult, light, bright, a little nervous | Um, pass! | Wait, wait, I don't believe you! | Oh no. Oh no, no, no. | Oops! Sorry! | I won? I won! |
| Lioness | Female, 40s, rich, commanding, calm | Go on without me. | Look at me and say that again. | Enjoy it while it lasts. | Then I owe you an apology. | Was there ever any doubt? |
| Zebra | Female, 30s, flat, sarcastic, bored | Yeah, no. | Sure you did. | Whatever. Give me the cards. | Wow. An honest one. | It's not black and white. I just won. |
| Doe | Female, 30s, gentle, breathy, polite | I'll pass, thank you. | I'm sorry, I have to ask. | I'm a terrible liar, aren't I? | Forgive me. | It's always the quiet ones. |
| Meera | Adult female, 30s, Indian English accent, playful and teasing | Chalo, pass. | Arre, jhooth! Show me. | Uff. Caught. | Accha? Really? | Told you, na? Never doubt me. |

## 6. Body animations (optional, batch 2)

I build breathing, looking around, holding cards, throwing, slamming and all five gestures in code. Longer performances look better from motion capture. On Mixamo, search for these and download as FBX **without skin**, 30 fps. Send the closest match you like.

| File | Search for | Used when |
| --- | --- | --- |
| `anim-sit-idle` | sitting idle | Resting at the table |
| `anim-sit-laugh` | sitting laughing | After catching a liar |
| `anim-sit-disbelief` | sitting disbelief | Wrong call |
| `anim-sit-angry` | sitting angry | Third anger bar |
| `anim-sit-victory` | sitting victory, sitting cheering | Winning the game |
| `anim-guitar` | guitar playing | Musician |
| `anim-bartender` | bartending, wiping | Bartender |

## What I handle

- Seating, sitting poses, card grip, throws, gestures, blinking, gaze and the four anger levels
- First-person arms and body, made from each character's own model
- First-person and overhead cameras, bar layout, lighting, neon and shadows
- The challenge sequence, card reveal, pile pickup, deal and victory scene
- Seats for 3 to 6 players, character picker, streamer mode, reconnects and phone layout
- Sound mixing, volume controls and subtitles
- File compression, loading, performance and a fallback to the current view

## Two choices I made

- **Clothes follow the 2D art, not the plan's wardrobe table.** Fox gets the plum suit, Bear the shirt and braces, Panther the suit. The home screen and picker already show those. Meera is the exception and follows the plan.
- **Dresses end above the knee.** Floor-length skirts tear when a rigged character sits down.

The extra outfits and the *Last Orders* mode are left out because the plan schedules them after the core game.
