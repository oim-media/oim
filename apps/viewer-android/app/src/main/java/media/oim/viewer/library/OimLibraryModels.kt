/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.library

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
    val createdAt: String? = null
) {
    fun localizedTitle(lang: String): String {
        return if (lang.startsWith("en", ignoreCase = true) && !titleEn.isNullOrBlank()) titleEn else title
    }

    fun localizedDescription(lang: String): String {
        return if (lang.startsWith("en", ignoreCase = true) && !descriptionEn.isNullOrBlank()) descriptionEn else description
    }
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
