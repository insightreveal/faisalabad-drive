# Boundary verification — required before claiming complete municipal coverage

Do not treat every feature named "Faisalabad" as the Municipal Corporation boundary. Faisalabad District, the metropolitan/planning area, development authority jurisdiction, and Municipal Corporation limits may differ.

Before locking the game boundary:
1. Find the official Municipal Corporation / local government boundary polygon from an authoritative source.
2. Compare candidate OSM administrative relations against the official map.
3. Record source title, issuing authority, publication date, map scale, coordinate reference system, and any legal notification/reference number.
4. Check polygon validity, multipart geometry, holes, islands, and boundary gaps.
5. Compare the candidate polygon visually with the official map and document discrepancies.
6. Only then use the verified polygon to clip roads, buildings, POIs, parks, and water layers.
7. Display data source and OSM attribution in-game.

If an authoritative digital polygon is unavailable, georeference the official boundary map and digitize the boundary with an explicit uncertainty note. Never silently substitute Faisalabad District or an arbitrary radius.
