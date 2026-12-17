# Hero clip: two women walk in and sit down

Once these clips exist, the hero will play one after the curtain lifts: two women enter the boutique and take the two chairs, then scrolling takes over.
These two pictures are the same room with nobody in it, so a clip that starts from them lines up with the website exactly:

- `start-wide.png` (16:9, computers)
- `start-tall.png` (9:16, phones)

## Making the clip

Give one picture to an image-to-video tool as the **first frame** (Google Veo / Flow, Kling and Runway all accept one), with this text:

> Locked-off camera, no zoom, no cuts. Two elegant adult Indian women in silk sarees walk into this warm wood-panelled saree boutique, one from the left in a mint green and gold saree, one from the right in a red and gold Banarasi saree. They walk naturally to the round table, smile at each other, and each sits down in a green velvet chair, one on either side of the table. The sarees move and fold softly as they walk and sit. Room, shelves, lamps and furniture stay exactly as they are. Photorealistic, sharp focus, natural skin, warm light. No text.

Settings: 8 seconds, 1080p or higher, no sound. Make one from each picture.

Or film your own models: camera on a tripod, the same walk and sit, plain green or plain light background.

Save the finished clips as `walk-wide.mp4` and `walk-tall.mp4` in `couture/public/boutique`, then restart the site. The hero picks them up by itself:
the curtain lifts, the clip plays once, and scrolling moves closer to the two women. Without `walk-tall.mp4`, phones show the middle of the wide clip.
Without either, the hero keeps the present walk through the boutique.
