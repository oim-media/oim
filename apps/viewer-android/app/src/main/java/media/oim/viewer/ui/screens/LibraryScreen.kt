/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.staggeredgrid.LazyStaggeredGridScope
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridItemSpan
import androidx.compose.foundation.lazy.staggeredgrid.items
import androidx.compose.foundation.lazy.staggeredgrid.rememberLazyStaggeredGridState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.BrokenImage
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudDownload
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.FilterNone
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.SubcomposeAsyncImage
import media.oim.viewer.R
import media.oim.viewer.library.OimLibraryItem
import media.oim.viewer.library.OimLibraryLoadState
import media.oim.viewer.library.WorkRef
import media.oim.viewer.ui.OimStudioUiState
import media.oim.viewer.ui.components.OimBrandMark
import media.oim.viewer.ui.components.UrlDialog
import media.oim.viewer.ui.components.thumbnailRequest
import media.oim.viewer.ui.theme.SheetBarIcons
import media.oim.viewer.ui.theme.sectionTitle

private val GRID_PADDING = 12.dp

/** The home: the last works opened, the public library under them, and a button for the reader's own files. */
@Composable
fun LibraryScreen(
    state: OimStudioUiState,
    onRefreshLibrary: () -> Unit,
    onLoadMore: () -> Unit,
    onOpenLibraryItem: (OimLibraryItem) -> Unit,
    onOpenRecent: (WorkRef) -> Unit,
    onOpenLocalFile: () -> Unit,
    onLoadRemoteUrl: (String) -> Unit,
    onUpdateEndpoints: (apiBaseUrl: String, customCatalogUrl: String) -> Unit,
    onSearchQueryChange: (String) -> Unit,
    onSelectCategory: (String?) -> Unit,
    onToggleTheme: () -> Unit,
    modifier: Modifier = Modifier
) {
    var searching by rememberSaveable { mutableStateOf(false) }
    var showOptions by remember { mutableStateOf(false) }
    var showUrlDialog by remember { mutableStateOf(false) }
    var showServerDialog by remember { mutableStateOf(false) }

    val loaded = state.libraryState as? OimLibraryLoadState.Loaded
    val query = state.librarySearchQuery.trim()
    val categories = remember(loaded?.items) { loaded?.items.orEmpty().map { it.category }.filter { it.isNotBlank() }.distinct() }
    val shown = remember(loaded?.items, state.selectedCategory, query) {
        loaded?.items.orEmpty().filter { item ->
            (state.selectedCategory == null || item.category == state.selectedCategory) &&
                (query.isEmpty() || (listOfNotNull(item.title, item.titleEn, item.category) + item.tags).any { it.contains(query, ignoreCase = true) })
        }
    }

    val gridState = rememberLazyStaggeredGridState()
    val unfiltered = state.selectedCategory == null && query.isEmpty()
    LaunchedEffect(gridState, shown.size, loaded?.nextCursor, loaded?.isLoadingMore, unfiltered) {
        if (!unfiltered || loaded?.nextCursor == null || loaded.isLoadingMore) return@LaunchedEffect
        snapshotFlow { (gridState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: -1) to gridState.layoutInfo.totalItemsCount }
            .collect { (last, total) -> if (total > 0 && last >= total - 6) onLoadMore() }
    }

    // The grid keeps its first item in place when a row comes in above it: at the top, the new row must show.
    LaunchedEffect(state.recents.firstOrNull()?.key) {
        if (gridState.firstVisibleItemIndex <= 2) gridState.scrollToItem(0)
    }

    val underBar = WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom)
    Box(modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))) {
        Column(Modifier.fillMaxSize()) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 8.dp, bottom = 4.dp)
            ) {
                OimBrandMark(size = 26.dp, tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.padding(end = 10.dp))
                Text(
                    "OIM",
                    style = MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.Medium),
                    color = MaterialTheme.colorScheme.onBackground,
                    modifier = Modifier.weight(1f).semantics { heading() }
                )
                HomeButton(
                    if (searching) Icons.Outlined.Close else Icons.Outlined.Search,
                    if (searching) R.string.close_search else R.string.search, "library_search_toggle"
                ) {
                    if (searching) onSearchQueryChange("")
                    searching = !searching
                }
                HomeButton(Icons.Outlined.MoreVert, R.string.more_options, "library_settings_button") { showOptions = true }
            }
            AnimatedVisibility(searching, enter = fadeIn() + expandVertically(), exit = fadeOut() + shrinkVertically()) {
                OutlinedTextField(
                    value = state.librarySearchQuery,
                    onValueChange = onSearchQueryChange,
                    singleLine = true,
                    placeholder = { Text(stringResource(R.string.library_search_hint)) },
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 4.dp).testTag("library_search_input")
                )
            }

            LazyVerticalStaggeredGrid(
                state = gridState,
                columns = StaggeredGridCells.Adaptive(140.dp),
                contentPadding = PaddingValues(start = GRID_PADDING, end = GRID_PADDING, bottom = 104.dp + underBar.asPaddingValues().calculateBottomPadding()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalItemSpacing = 8.dp,
                modifier = Modifier.fillMaxSize()
            ) {
                if (state.recents.isNotEmpty() && unfiltered) {
                    line("recents-title") { SectionTitle(R.string.continue_viewing, Modifier.padding(top = 8.dp, bottom = 4.dp)) }
                    line("recents") {
                        LazyRow(
                            contentPadding = PaddingValues(horizontal = 20.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.edgeToEdge().height(132.dp)
                        ) {
                            items(state.recents, key = { it.key }) { work ->
                                WorkPicture(
                                    image = work.image, label = work.label, ratio = (work.aspect ?: 1f).coerceIn(0.5f, 2f),
                                    matchHeight = true, tag = "recent_work", onClick = { onOpenRecent(work) }
                                )
                            }
                        }
                    }
                }
                line("library-title") {
                    Column {
                        SectionTitle(R.string.library, Modifier.padding(top = 12.dp))
                        if (categories.size > 1) {
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(20.dp),
                                modifier = Modifier.edgeToEdge().horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp)
                            ) {
                                CategoryTab(stringResource(R.string.filter_all), state.selectedCategory == null) { onSelectCategory(null) }
                                categories.forEach { category ->
                                    CategoryTab(categoryLabel(category), state.selectedCategory == category) { onSelectCategory(category) }
                                }
                            }
                        }
                    }
                }
                when (state.libraryState) {
                    is OimLibraryLoadState.Loading -> line("loading") {
                        Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxWidth().height(200.dp).testTag("library_loading_card")) {
                            CircularProgressIndicator(strokeWidth = 2.dp)
                        }
                    }
                    is OimLibraryLoadState.Error -> line("error") {
                        Notice(R.string.library_error_title, R.string.library_error_detail) {
                            Button(onClick = onRefreshLibrary, modifier = Modifier.testTag("library_retry_button")) { Text(stringResource(R.string.try_again)) }
                        }
                    }
                    is OimLibraryLoadState.Loaded -> {
                        items(shown, key = { it.id + it.oimUrl }, contentType = { "work" }) { item ->
                            WorkPicture(
                                image = item.thumbnailUrl ?: item.oimUrl, label = item.localizedTitle(state.selectedLanguage),
                                ratio = (item.aspectRatioValue ?: 1f).coerceIn(0.62f, 2.2f),
                                matchHeight = false, tag = "library_item_${item.id}", pages = item.pages.size, onClick = { onOpenLibraryItem(item) }
                            )
                        }
                        if (shown.isEmpty()) line("nothing") { Notice(R.string.nothing_found, R.string.nothing_found_detail) {} }
                        if (loaded?.nextCursor != null) line("more") {
                            TextButton(onClick = onLoadMore, enabled = !loaded.isLoadingMore, modifier = Modifier.testTag("library_load_more_button")) {
                                Text(stringResource(if (loaded.isLoadingMore) R.string.loading else R.string.load_more))
                            }
                        }
                    }
                }
            }
        }

        ExtendedFloatingActionButton(
            onClick = onOpenLocalFile,
            icon = { Icon(Icons.Outlined.FolderOpen, contentDescription = null) },
            text = { Text(stringResource(R.string.open_file), style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold)) },
            shape = RoundedCornerShape(18.dp),
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary,
            modifier = Modifier.align(Alignment.BottomEnd).windowInsetsPadding(underBar).padding(16.dp).testTag("library_open_local_button")
        )
    }

    if (showOptions) {
        Options(
            state = state,
            onDismiss = { showOptions = false },
            onOpenUrl = { showUrlDialog = true },
            onRefresh = onRefreshLibrary,
            onToggleTheme = onToggleTheme,
            onServer = { showServerDialog = true }
        )
    }
    if (showUrlDialog) UrlDialog(onOpen = onLoadRemoteUrl, onDismiss = { showUrlDialog = false })
    if (showServerDialog) ServerDialog(state, onUpdateEndpoints) { showServerDialog = false }
}

private fun LazyStaggeredGridScope.line(key: String, content: @Composable () -> Unit) =
    item(key = key, span = StaggeredGridItemSpan.FullLine) { content() }

/** A row inside the grid that runs to both edges of the screen, past the grid's padding. */
private fun Modifier.edgeToEdge(): Modifier = layout { measurable, constraints ->
    val extra = (GRID_PADDING * 2).roundToPx()
    val placeable = measurable.measure(constraints.copy(minWidth = 0, maxWidth = constraints.maxWidth + extra))
    layout(constraints.maxWidth, placeable.height) { placeable.place(-extra / 2, 0) }
}

@Composable
private fun SectionTitle(text: Int, modifier: Modifier = Modifier) {
    Text(
        stringResource(text),
        style = MaterialTheme.typography.sectionTitle,
        color = MaterialTheme.colorScheme.onBackground,
        modifier = modifier.padding(start = 8.dp).semantics { heading() }
    )
}

@Composable
private fun HomeButton(icon: ImageVector, label: Int, tag: String, onClick: () -> Unit) {
    IconButton(onClick = onClick, modifier = Modifier.testTag(tag)) {
        Icon(icon, contentDescription = stringResource(label), tint = MaterialTheme.colorScheme.onBackground)
    }
}

@Composable
private fun CategoryTab(label: String, selected: Boolean, onClick: () -> Unit) {
    val ink = MaterialTheme.colorScheme.onBackground
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .selectable(selected, role = Role.Tab, onClick = onClick)
            .height(48.dp)
            .drawBehind { if (selected) drawRect(ink, Offset(0f, size.height - 2.dp.toPx()), Size(size.width, 2.dp.toPx())) }
    ) {
        Text(
            label,
            style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Medium),
            color = if (selected) ink else MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

/** The catalogue names its categories in one language, some in Spanish and some in English. */
@Composable
private fun categoryLabel(category: String): String = when (category) {
    "Presentaciones" -> stringResource(R.string.category_presentations)
    "Social Media" -> stringResource(R.string.category_social)
    "Arte & Ilustración" -> stringResource(R.string.category_art)
    "Animación" -> stringResource(R.string.category_animation)
    "UI & Interfaces" -> stringResource(R.string.category_interfaces)
    else -> category
}

@Composable
private fun Notice(title: Int, detail: Int, action: @Composable () -> Unit) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 48.dp).testTag("library_notice")
    ) {
        Text(stringResource(title), style = MaterialTheme.typography.sectionTitle, textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onBackground)
        Text(stringResource(detail), style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant)
        action()
    }
}

@Composable
private fun WorkPicture(image: String?, label: String, ratio: Float, matchHeight: Boolean, tag: String, pages: Int = 0, onClick: () -> Unit) {
    val context = LocalContext.current
    val missing: @Composable () -> Unit = {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxSize().padding(8.dp)) {
            if (matchHeight) {
                Text(label, style = MaterialTheme.typography.bodyMedium, maxLines = 3, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
            } else {
                Icon(Icons.Outlined.BrokenImage, contentDescription = null, modifier = Modifier.size(24.dp))
            }
        }
    }
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(10.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
        contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = (if (matchHeight) Modifier else Modifier.fillMaxWidth()).aspectRatio(ratio, matchHeightConstraintsFirst = matchHeight).testTag(tag)
    ) {
        if (image == null) missing()
        else SubcomposeAsyncImage(
            model = remember(image) { thumbnailRequest(context, image) },
            contentDescription = label,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize(),
            error = { missing() }
        )
        if (pages > 0) {
            val count = stringResource(R.string.pack_pages, pages)
            Box(contentAlignment = Alignment.TopEnd, modifier = Modifier.fillMaxSize().padding(8.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier.background(Color.Black.copy(alpha = 0.65f), RoundedCornerShape(6.dp)).padding(horizontal = 7.dp, vertical = 3.dp)
                        .clearAndSetSemantics { contentDescription = count }
                ) {
                    Icon(Icons.Outlined.FilterNone, contentDescription = null, tint = Color.White, modifier = Modifier.size(12.dp))
                    Text("$pages", color = Color.White, style = MaterialTheme.typography.labelMedium)
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Options(
    state: OimStudioUiState,
    onDismiss: () -> Unit,
    onOpenUrl: () -> Unit,
    onRefresh: () -> Unit,
    onToggleTheme: () -> Unit,
    onServer: () -> Unit
) {
    val entry: @Composable (ImageVector, Int, () -> Unit) -> Unit = { icon, label, action ->
        ListItem(
            headlineContent = { Text(stringResource(label), style = MaterialTheme.typography.bodyLarge) },
            leadingContent = { Icon(icon, contentDescription = null) },
            colors = ListItemDefaults.colors(containerColor = Color.Transparent),
            modifier = Modifier.clickable {
                onDismiss()
                action()
            }
        )
    }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        SheetBarIcons(dark = false)
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
            entry(Icons.Outlined.CloudDownload, R.string.open_from_url, onOpenUrl)
            entry(Icons.Outlined.Refresh, R.string.action_refresh_library, onRefresh)
            if (state.isDarkTheme) entry(Icons.Outlined.LightMode, R.string.switch_to_light, onToggleTheme)
            else entry(Icons.Outlined.DarkMode, R.string.switch_to_dark, onToggleTheme)
            entry(Icons.Outlined.Settings, R.string.server_settings, onServer)
        }
    }
}

@Composable
private fun ServerDialog(state: OimStudioUiState, onSave: (String, String) -> Unit, onDismiss: () -> Unit) {
    var api by rememberSaveable { mutableStateOf(state.apiBaseUrl) }
    var catalog by rememberSaveable { mutableStateOf(state.customCatalogUrl) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.server_settings)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = api, onValueChange = { api = it }, singleLine = true, label = { Text(stringResource(R.string.api_url)) },
                    modifier = Modifier.fillMaxWidth().testTag("endpoint_api_base_input")
                )
                OutlinedTextField(
                    value = catalog, onValueChange = { catalog = it }, singleLine = true, label = { Text(stringResource(R.string.catalog_url)) },
                    modifier = Modifier.fillMaxWidth().testTag("endpoint_catalog_url_input")
                )
            }
        },
        confirmButton = {
            TextButton(onClick = { onDismiss(); onSave(api, catalog) }, modifier = Modifier.testTag("confirm_endpoint_save_button")) { Text(stringResource(R.string.save)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) } }
    )
}
