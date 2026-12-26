/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.ui.components

import android.content.Context
import coil.request.ImageRequest

/** The one request for a work's picture: the gallery, the recent works and the viewer share it, so the viewer has it in memory. */
internal fun thumbnailRequest(context: Context, image: String): ImageRequest =
    ImageRequest.Builder(context)
        .data(image)
        .size(540, 960)
        .crossfade(180)
        .memoryCacheKey(image)
        .diskCacheKey(image)
        .build()
