/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class OimLibraryClientTest {

    @Test
    fun libraryClient_parsesRealWorkerShowcaseResponse() {
        val client = OimLibraryClient()
        val realShowcaseJson = """
            {
              "items": [
                {
                  "id": "550e8400-e29b-41d4-a716-446655440000",
                  "title": "Cartel Urbano",
                  "title_en": "Urban Poster",
                  "description": "Diseño interactivo",
                  "description_en": "Interactive design",
                  "thumbnail_url": "https://assets.oim.media/thumb/poster.webp",
                  "media_url": "https://assets.oim.media/oim/poster.oim.png",
                  "type": "image",
                  "aspect_ratio": "4:3",
                  "category": "Editorial",
                  "tags": ["poster", "parallax"],
                  "features": ["i18n"],
                  "created_at": "2026-10-01T12:00:00Z",
                  "is_template": true
                }
              ],
              "next_cursor": "cursor_abc"
            }
        """.trimIndent()

        val (items, cursor) = client.parseShowcaseResponse(realShowcaseJson, "https://library.oim.media/v1/showcase")
        assertEquals(1, items.size)
        assertEquals("cursor_abc", cursor)
        assertEquals("Cartel Urbano", items[0].localizedTitle("es"))
        assertEquals("Urban Poster", items[0].localizedTitle("en"))
        assertEquals("https://assets.oim.media/oim/poster.oim.png", items[0].oimUrl)
        assertEquals("https://assets.oim.media/thumb/poster.webp", items[0].thumbnailUrl)
        assertTrue(items[0].isTemplate)
    }

    @Test
    fun aPackBringsItsPagesCoverFirst() {
        val json = """
            {"items": [
              {"id": "p", "title": "Etiquetas", "title_en": "Labels", "media_url": "https://assets.oim.media/a", "thumbnail_url": "https://assets.oim.media/a.webp", "aspect_ratio": "1/1",
               "pages": [
                 {"media_url": "https://assets.oim.media/a", "thumbnail_url": "https://assets.oim.media/a.webp", "aspect_ratio": "1/1"},
                 {"media_url": "https://assets.oim.media/b", "thumbnail_url": null, "aspect_ratio": "4/5"},
                 {"thumbnail_url": "https://assets.oim.media/lost.webp"}
               ]},
              {"id": "s", "title": "Sola", "media_url": "https://assets.oim.media/s", "aspect_ratio": "1/1"}
            ]}
        """.trimIndent()
        val (items, _) = OimLibraryClient().parseShowcaseResponse(json, "https://library.oim.media/v1/showcase")
        assertEquals(listOf(2, 0), items.map { it.pages.size })

        val work = items[0].toWork("en")
        assertEquals("https://assets.oim.media/a", work.key)
        assertEquals(listOf(work.copy(pages = emptyList()), WorkRef("https://assets.oim.media/b", "Labels · 2", "https://assets.oim.media/b", 0.8f, "https://oim.media/showcase/p")), work.pages)
        assertTrue(items[1].toWork("es").pages.isEmpty())
    }

    @Test
    fun libraryClient_parsesRealOimCatalogShapes() {
        val client = OimLibraryClient()
        val sampleCatalogJson = """
            {
              "items": [
                {
                  "id": "banner-01",
                  "title": {"es": "Cartel Interactivo", "en": "Interactive Banner"},
                  "description": "Demo oficial",
                  "author": {"name": "OIM Team"},
                  "category": "Templates",
                  "media_url": "/media/banner-01.oim.png",
                  "languages": ["es", "en"]
                }
              ]
            }
        """.trimIndent()
        val (parsed, _) = client.parseShowcaseResponse(sampleCatalogJson, "https://library.oim.media/v1/showcase")
        assertEquals(1, parsed.size)
        assertEquals("banner-01", parsed[0].id)
        assertEquals("Cartel Interactivo", parsed[0].title)
        assertEquals("https://library.oim.media/media/banner-01.oim.png", parsed[0].oimUrl)
        assertEquals(listOf("es", "en"), parsed[0].languages)
    }
}
