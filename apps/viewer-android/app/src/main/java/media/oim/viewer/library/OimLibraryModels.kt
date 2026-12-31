/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.library

/** One page of a pack. */
data class OimLibraryPage(val oimUrl: String, val thumbnailUrl: String? = null, val aspectRatio: String? = null)

/**
 * Item fetched from the real OIM public showcase (`https://library.oim.media/v1/showcase`).
 */
data class OimLibraryItem(
    val id: String,
    val title: String,
    val titleEn: String? = null,
    val description: String,
    val descriptionEn: String? = null,
    val author: String = "OIM",
    val category: String,
    val type: String = "image",
    val aspectRatio: String? = null,
    val tags: List<String> = emptyList(),
    val features: List<String> = emptyList(),
    val oimUrl: String,
    val thumbnailUrl: String? = null,
    val languages: List<String> = emptyList(),
    val isTemplate: Boolean = false,
    val createdAt: String? = null,
    /** A pack: all its pages in order, the cover first. Empty for a work on its own. */
    val pages: List<OimLibraryPage> = emptyList()
) {
    /** Width over height of `16/9` or `1080:1350`; null when the catalogue gives none. */
    val aspectRatioValue: Float?
        get() = ratioOf(aspectRatio)

    /** The work's page on oim.media; null for the works of another catalogue. */
    val shareLink: String?
        get() = "https://oim.media/showcase/$id".takeIf { oimUrl.startsWith("https://assets.oim.media/") }

    /** What the viewer opens: the work and, in a pack, each of its pages. */
    fun toWork(lang: String): WorkRef {
        val title = localizedTitle(lang)
        val cover = WorkRef(key = oimUrl, label = title, image = thumbnailUrl ?: oimUrl, aspect = aspectRatioValue, link = shareLink)
        return cover.copy(pages = pages.mapIndexed { i, page ->
            if (page.oimUrl == oimUrl) cover
            else WorkRef(page.oimUrl, "$title · ${i + 1}", page.thumbnailUrl ?: page.oimUrl, ratioOf(page.aspectRatio), shareLink)
        })
    }

    fun localizedTitle(lang: String): String {
        return if (lang.startsWith("en", ignoreCase = true) && !titleEn.isNullOrBlank()) titleEn else title
    }

    fun localizedDescription(lang: String): String {
        return if (lang.startsWith("en", ignoreCase = true) && !descriptionEn.isNullOrBlank()) descriptionEn else description
    }
}

private fun ratioOf(text: String?): Float? {
    val (w, h) = text.orEmpty().split('/', ':').map { it.trim().toFloatOrNull() ?: return null }.takeIf { it.size == 2 } ?: return null
    return (w / h).takeIf { it.isFinite() && it > 0f }
}

sealed interface OimLibraryLoadState {
    data object Loading : OimLibraryLoadState

    data class Loaded(
        val items: List<OimLibraryItem>,
        val sourceEndpoint: String,
        val nextCursor: String? = null,
        val isLoadingMore: Boolean = false
    ) : OimLibraryLoadState

    data class Error(
        val title: String,
        val detail: String,
        val attemptedEndpoints: List<String>
    ) : OimLibraryLoadState
}
