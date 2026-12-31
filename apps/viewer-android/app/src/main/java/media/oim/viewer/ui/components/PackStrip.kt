/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import media.oim.viewer.R
import media.oim.viewer.library.WorkRef

/** The pages of an open pack: a preview of each, in a row with an arrow at each end, or in a column beside a sideways work. */
@Composable
fun PackStrip(pages: List<WorkRef>, open: String, sideways: Boolean, onOpen: (WorkRef) -> Unit, modifier: Modifier = Modifier) {
    val current = pages.indexOfFirst { it.key == open }
    if (current < 0) return
    val previews: @Composable () -> Unit = {
        pages.forEachIndexed { i, page -> Preview(page, i, pages.size, i == current, sideways) { onOpen(page) } }
    }
    if (sideways) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = modifier.testTag("pack_strip")) { previews() }
        return
    }
    val arrow: @Composable (Int) -> Unit = { step ->
        IconButton(onClick = { onOpen(pages[(current + step).mod(pages.size)]) }) {
            Icon(
                if (step < 0) Icons.AutoMirrored.Outlined.KeyboardArrowLeft else Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                contentDescription = stringResource(if (step < 0) R.string.previous_page else R.string.next_page)
            )
        }
    }
    Row(
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = modifier.padding(vertical = 6.dp).testTag("pack_strip")
    ) {
        arrow(-1)
        previews()
        arrow(1)
    }
}

@Composable
private fun Preview(page: WorkRef, index: Int, total: Int, open: Boolean, sideways: Boolean, onClick: () -> Unit) {
    val context = LocalContext.current
    val image = page.image ?: page.key
    val label = stringResource(R.string.page_of, index + 1, total)
    val ink = MaterialTheme.colorScheme.onSurface
    Surface(
        selected = open,
        onClick = onClick,
        shape = RoundedCornerShape(8.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
        border = BorderStroke(2.dp, if (open) ink else ink.copy(alpha = 0.2f)),
        modifier = (if (sideways) Modifier.width(48.dp) else Modifier.height(60.dp))
            // Three pages have to fit beside the arrows of a narrow phone.
            .aspectRatio((page.aspect ?: 1f).coerceIn(0.5f, 1.2f), matchHeightConstraintsFirst = !sideways)
            .semantics { contentDescription = label }
    ) {
        AsyncImage(
            model = remember(image) { thumbnailRequest(context, image) }, contentDescription = null,
            contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()
        )
    }
}
