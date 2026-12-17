/**
 * AATWS - Advanced Alt-Tab Window Switcher
 * SwitcherList
 *
 * @author     GdH <G-dH@github.com>
 * @copyright  2021-2025
 * @license    GPL-3.0
 */

'use strict';

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as SwitcherPopup from 'resource:///org/gnome/shell/ui/switcherPopup.js';
import { AppIcon, WindowIcon, SysActionIcon, ShowAppsIcon } from './switcherItems.js';

// gettext
let _;


/* Item structure:
   Window: (WindowIcon)icon.window
                           .app
                           .titleLabel
                           ._isWindow
                           ._icon
                           ._id
                           ._closeButton


   App:    (AppIcon)icon.app
                        .titleLabel
                        .cachedWindows
                        ._appDetails
                        ._isApp
                        .icon
                        ._id

*/

export function init(me) {
    _ = me._;
}

export function cleanGlobal() {
    _ = null;
}

// Fraction of the monitor height the multi-row switcher may occupy
// before its content starts scrolling vertically
const GRID_MAX_HEIGHT_RATIO = 0.8;
// Free space kept between the switcher and the monitor edges (px)
const GRID_SCREEN_MARGIN = 20;
const GRID_SCROLL_TIME = 100;
// Maximum number of lines a title may wrap to in the multi-row layout
const GRID_TITLE_MAX_LINES = 3;
// St.ScrollView default fade size, used if the theme doesn't define -st-vfade-offset
const GRID_FADE_OFFSET = 68;

/**
 * Layout manager that arranges children in a grid of uniform cells
 * instead of a single row. It subclasses Clutter.BoxLayout so that
 * St.BoxLayout (which casts its layout manager to ClutterBoxLayout
 * when setting spacing/orientation) keeps working.
 */
const GridBoxLayout = GObject.registerClass({
    GTypeName: `AATWSGridBoxLayout${Math.floor(Math.random() * 1000)}`,
}, class GridBoxLayout extends Clutter.BoxLayout {
    _init(params = {}) {
        super._init({ orientation: Clutter.Orientation.HORIZONTAL });
        // 0 = as many columns as fit into availWidth
        this.maxColumns = params.maxColumns ?? 0;
        this.availWidth = params.availWidth ?? Infinity;
        // fill the grid so that the last item ends at the bottom-right cell
        this.fillFromEnd = !!params.fillFromEnd;
        this.columns = 1;
        this.rows = 1;
        this._offset = 0;
    }

    _getChildren(container) {
        return container.get_children().filter(c => c.visible);
    }

    // Cells are sized by the items' minimum width: the preview/icon plus
    // the item padding, because window titles wrap in the grid (see
    // WrappedTitleLabel in switcherItems.js). Using the natural width would
    // let one long title widen every cell.
    _getCellSize(children) {
        let width = 0;
        for (const child of children)
            width = Math.max(width, child.get_preferred_width(-1)[0]);

        let height = 0;
        for (const child of children)
            height = Math.max(height, child.get_preferred_height(width)[1]);

        return [width, height];
    }

    _updateGrid(container) {
        const children = this._getChildren(container);
        const n = children.length;
        const [cellW, cellH] = this._getCellSize(children);
        const spacing = this.spacing;

        let columns = n;
        if (cellW > 0 && Number.isFinite(this.availWidth))
            columns = Math.floor((this.availWidth + spacing) / (cellW + spacing));
        if (this.maxColumns > 0)
            columns = Math.min(columns, this.maxColumns);
        columns = Math.max(1, Math.min(columns, n));

        this.columns = columns;
        this.rows = Math.max(1, Math.ceil(n / columns));
        this._offset = this.fillFromEnd ? this.rows * columns - n : 0;

        return {
            children,
            cellW,
            cellH,
            spacing,
            width: columns * cellW + (columns - 1) * spacing,
            height: this.rows * cellH + (this.rows - 1) * spacing,
        };
    }

    // position of the item in the visual grid
    getCell(index) {
        const pos = index + this._offset;
        return [pos % this.columns, Math.floor(pos / this.columns)];
    }

    // item index for the given cell, or -1 if the cell is empty
    getIndex(column, row, count) {
        if (column < 0 || column >= this.columns || row < 0 || row >= this.rows)
            return -1;
        const index = row * this.columns + column - this._offset;
        return index >= 0 && index < count ? index : -1;
    }

    vfunc_get_preferred_width(container, _forHeight) {
        const { width } = this._updateGrid(container);
        return [width, width];
    }

    vfunc_get_preferred_height(container, _forWidth) {
        const { height } = this._updateGrid(container);
        return [height, height];
    }

    vfunc_allocate(container, box) {
        const { children, cellW, cellH, spacing, width } = this._updateGrid(container);
        // center the grid horizontally if we got more space than needed
        const xStart = box.x1 + Math.max(0, Math.floor((box.get_width() - width) / 2));
        const childBox = new Clutter.ActorBox();
        children.forEach((child, i) => {
            const [col, row] = this.getCell(i);
            childBox.x1 = xStart + col * (cellW + spacing);
            childBox.y1 = box.y1 + row * (cellH + spacing);
            childBox.x2 = childBox.x1 + cellW;
            childBox.y2 = childBox.y1 + cellH;
            child.allocate(childBox);
        });
    }
});

export const SwitcherList = GObject.registerClass({
    GTypeName: `SwitcherList${Math.floor(Math.random() * 1000)}`,
}, class SwitcherList extends SwitcherPopup.SwitcherList {
    _init(items, opt, wsp) {
        super._init(false); // squareItems = false
        this._opt = opt;
        this._switcherParams = this._getSwitcherParams(opt, wsp);
        this._wsp = wsp;

        this._multiRow = !!opt.MULTI_ROW;
        if (this._multiRow)
            this._setGridLayout();

        this._addStatusLabel();

        this.icons = [];

        let showAppsIcon;
        let showAppsItemBox;
        const dashMode = this._switcherParams.dashMode;
        if (!items[0].get_title && (!dashMode && this._opt.INCLUDE_SHOW_APPS_ICON || (dashMode && opt.DASH_APP_INCLUDE_APPS_ICON))) {
            showAppsIcon = this._getShowAppsIcon();
            if (this._switcherParams.reverseOrder) {
                showAppsItemBox = this.addItem(showAppsIcon, showAppsIcon.titleLabel);
                this.icons.push(showAppsIcon);
            }
        }

        for (let i = 0; i < items.length; i++) {
            let item = items[i];
            let icon;
            if (item.get_title) {
                icon = new WindowIcon(item, i, this._switcherParams, this._opt);
            } else if (item.get_app_info) {
                icon = new AppIcon(item, i, this._switcherParams, this._opt);
                icon.connect('menu-state-changed',
                    (o, open) => {
                        this._opt.cancelTimeout = open;
                    }
                );
            } else {
                icon = new SysActionIcon(item, i, this._switcherParams, this._opt);
            }

            this.icons.push(icon);

            // compensate item height added by "running dot (line)" indicator
            const listItem = this.addItem(icon, icon.titleLabel);
            // In GS 46 the item bg become solid color and highlighting is made by altering the base color
            if (!this._opt.COLOR_STYLE_DEFAULT)
                listItem.add_style_class_name('item-box-custom');
            if (icon._isApp && (this._switcherParams.includeFavorites || this._switcherParams.searchActive)) {
                const margin = 1;
                listItem.set_style(`padding-bottom: ${margin}px;`);
            }

            // the icon could be an app, not only a window
            if (icon._isWindow) {
                icon.window.connectObject('unmanaged', this._removeWindow.bind(this), this);
            } else if (icon._isApp) {
                if (icon.app.cachedWindows.length > 0) {
                    icon.app.cachedWindows.forEach(w => {
                        w.connectObject('unmanaged', this._removeWindow.bind(this), this);
                    });
                }
            }
        }

        if (showAppsIcon && !this._switcherParams.reverseOrder) {
            showAppsItemBox = this.addItem(showAppsIcon, showAppsIcon.titleLabel);
            this.icons.push(showAppsIcon);
        }

        if (!this._opt.COLOR_STYLE_DEFAULT && showAppsItemBox)
            showAppsItemBox.add_style_class_name('item-box-custom');

        this.connect('destroy', this._onDestroy.bind(this));
    }

    _setGridLayout() {
        this._gridLayout = new GridBoxLayout({
            maxColumns: this._opt.MAX_COLUMNS,
            fillFromEnd: this._switcherParams.reverseOrder,
        });
        this._list.layout_manager = this._gridLayout;
        // content of the grid can only overflow vertically
        this._scrollView.remove_style_class_name('hfade');
        this._scrollView.add_style_class_name('vfade');
    }

    // Space the grid can use, derived from the monitor the popup is shown on
    _updateGridConstraints() {
        const monitor = Main.layoutManager.monitors[this._wsp._monitorIndex] ?? Main.layoutManager.primaryMonitor;
        const [, chromeW] = this.get_theme_node().adjust_preferred_width(0, 0);
        const [, listChromeW] = this._list.get_theme_node().adjust_preferred_width(0, 0);
        this._gridLayout.availWidth = Math.max(0, monitor.width - 2 * GRID_SCREEN_MARGIN - chromeW - listChromeW);
        return monitor;
    }

    get rows() {
        return this._gridLayout ? this._gridLayout.rows : 1;
    }

    // Returns index of the item in the given direction in the grid
    // direction: -1 = row up, +1 = row down
    getVerticalNeighbor(index, direction, wraparound) {
        const grid = this._gridLayout;
        const count = this._items.length;
        if (!grid || grid.rows < 2 || index < 0)
            return index;

        const [col, row] = grid.getCell(index);
        let targetRow = row + direction;
        if (targetRow < 0 || targetRow >= grid.rows) {
            if (!wraparound)
                return index;
            targetRow = targetRow < 0 ? grid.rows - 1 : 0;
        }

        let target = grid.getIndex(col, targetRow, count);
        // the cell may be empty if the target row is not complete,
        // select the closest item in that row
        for (let d = 1; target === -1 && d < grid.columns; d++) {
            target = grid.getIndex(col - d, targetRow, count);
            if (target === -1)
                target = grid.getIndex(col + d, targetRow, count);
        }

        return target === -1 ? index : target;
    }

    _addStatusLabel() {
        if (!this._opt.STATUS)
            return;

        this._statusLabel = new St.Label({
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'status-label',
        });

        this.add_child(this._statusLabel);
    }

    _getSwitcherParams(opt, wsp) {
        let showWinTitles = opt.WINDOW_TITLES === 1 || (opt.WINDOW_TITLES === 3 && wsp._singleApp);
        return {
            dashMode: wsp._dashMode,
            mouseControl: !wsp._keyboardTriggered,
            showingApps: wsp._showingApps,
            showItemTitle: wsp._showingApps ? opt.SHOW_APP_TITLES : showWinTitles,
            showWinTitles,
            winPrevSize: wsp._singleApp ? opt.SINGLE_APP_PREVIEW_SIZE : opt.WINDOW_PREVIEW_SIZE,
            hotKeys: opt.HOT_KEYS && wsp._keyboardTriggered,
            singleApp: wsp._singleApp,
            addAppDetails: !!wsp._searchQuery,
            includeFavorites: wsp._includeFavorites,
            searchActive: !!wsp._searchQuery,
            reverseOrder: wsp._shouldReverse(),
            // in the multi-row layout, window titles wrap instead of widening the item
            titleMaxLines: opt.MULTI_ROW ? GRID_TITLE_MAX_LINES : 0,
        };
    }

    _getShowAppsIcon() {
        const showAppsIcon = new ShowAppsIcon({
            iconSize: this._opt.APP_MODE_ICON_SIZE,
            showLabel: this._opt.SHOW_APP_TITLES,
            style: this._opt.colorStyle.TITLE_LABEL,
        });

        showAppsIcon.connect('button-press-event', (a, event) => {
            const btn = event.get_button();
            if (btn === Clutter.BUTTON_SECONDARY) {
                Main.overview.toggle();
                return Clutter.EVENT_STOP;
            } else if (btn === Clutter.BUTTON_MIDDLE) {
                this._wsp._openPrefsWindow();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        return showAppsIcon;
    }

    _onDestroy() {
        this.icons.forEach(icon => {
            if (icon.app?.cachedWindows) {
                icon.app.cachedWindows.forEach(w => {
                    w.disconnectObject(this);
                });
            } else {
                icon.window?.disconnectObject(this);
            }
        });
    }

    vfunc_get_preferred_width(forHeight) {
        if (!this._gridLayout)
            return super.vfunc_get_preferred_width(forHeight);

        this._updateGridConstraints();
        const [listMin, listNat] = this._list.get_preferred_width(-1);
        return this.get_theme_node().adjust_preferred_width(listMin, listNat);
    }

    _getGridPreferredHeight() {
        const monitor = this._updateGridConstraints();
        let [listMin, listNat] = this._list.get_preferred_height(-1);
        const maxHeight = Math.floor(monitor.height * GRID_MAX_HEIGHT_RATIO);
        listMin = Math.min(listMin, maxHeight);
        listNat = Math.min(listNat, maxHeight);
        return this.get_theme_node().adjust_preferred_height(listMin, listNat);
    }

    vfunc_get_preferred_height() {
        if (this._gridLayout)
            return this._addStatusLabelHeight(...this._getGridPreferredHeight());

        let maxChildMin = 0;
        let maxChildNat = 0;

        for (let i = 0; i < this._items.length; i++) {
            let [childMin, childNat] = this._items[i].get_preferred_height(-1);
            maxChildMin = Math.max(childMin, maxChildMin);
            maxChildNat = Math.max(childNat, maxChildNat);
        }

        if (this._squareItems) {
            let [childMin] = this._maxChildWidth(-1);
            maxChildMin = Math.max(childMin, maxChildMin);
            maxChildNat = maxChildMin;
        }

        const orientation = this._list.orientation === undefined ? 'vertical' : 'orientation';
        let multiplier = this._list[orientation] ? this._items.length : 1;
        let spacing = this._list.get_theme_node().get_length('spacing') * (multiplier - 1);
        maxChildMin = maxChildMin * multiplier + spacing;
        maxChildNat = maxChildNat * multiplier + spacing;

        let themeNode = this.get_theme_node();
        let [minHeight, natHeight] = themeNode.adjust_preferred_height(maxChildMin, maxChildNat);

        return this._addStatusLabelHeight(minHeight, natHeight);
    }

    _addStatusLabelHeight(minHeight, natHeight) {
        const spacing = this.get_theme_node().get_padding(St.Side.BOTTOM);
        let labelMin, labelNat;
        if (this._statusLabel)
            [labelMin, labelNat] = this._statusLabel.get_preferred_height(-1);
        else
            [labelMin, labelNat] = [0, 0];

        const multiplier = this._opt.STATUS ? 1 : 0;
        minHeight += multiplier * labelMin + spacing;
        natHeight += multiplier * labelNat + spacing;

        return [minHeight, natHeight];
    }

    vfunc_allocate(box) {
        let themeNode = this.get_theme_node();
        let contentBox = themeNode.get_content_box(box);
        const spacing = themeNode.get_padding(St.Side.BOTTOM);
        const statusLabelHeight = this._statusLabel ? this._statusLabel.height : spacing;
        const totalLabelHeight = statusLabelHeight;

        box.y2 -= totalLabelHeight;
        super.vfunc_allocate(box);

        // Hooking up the parent vfunc will call this.set_allocation() with
        // the height without the label height, so call it again with the
        // correct size here.
        box.y2 += totalLabelHeight;


        this.set_allocation(box);

        // the highlighted item could not be scrolled into view before the first allocation
        if (this._gridLayout && !this._gridScrollInitialized && this._highlighted > -1) {
            this._gridScrollInitialized = true;
            this._scrollToItemVertically(this._highlighted, false);
        }

        if (this._statusLabel) {
            const childBox = new Clutter.ActorBox();
            childBox.x1 = contentBox.x1 + 5;
            childBox.x2 = contentBox.x2;
            childBox.y2 = contentBox.y2;
            childBox.y1 = childBox.y2 - statusLabelHeight;
            this._statusLabel.allocate(childBox);
        }
    }

    _onItemMotion(item) {
        // Avoid reentrancy
        const icon = this.icons[this._items.indexOf(item)];
        if (item !== this._items[this._highlighted] || (this._opt.INTERACTIVE_INDICATORS && !icon._mouseControlsSet))
            this._itemEntered(this._items.indexOf(item));

        return Clutter.EVENT_PROPAGATE;
    }

    _onItemEnter(item) {
        // Avoid reentrance
        // if (item !== this._items[this._highlighted])
        this._itemEntered(this._items.indexOf(item));

        return Clutter.EVENT_PROPAGATE;
    }

    highlight(index) {
        if (this._items[this._highlighted]) {
            this._items[this._highlighted].remove_style_pseudo_class('selected');
            if (this._opt.colorStyle.STYLE)
                this._items[this._highlighted].remove_style_class_name(this._opt.colorStyle.SELECTED);
        }

        if (this._items[index]) {
            this._items[index].add_style_pseudo_class('selected');
            if (this._opt.colorStyle.STYLE) {
                // this._items[index].remove_style_class_name(this._opt.colorStyle.FOCUSED);
                this._items[index].add_style_class_name(this._opt.colorStyle.SELECTED);
            }
        }

        this._highlighted = index;

        if (this._gridLayout) {
            this._scrollToItemVertically(index);
            return;
        }

        let adjustment = this._scrollView.get_hadjustment
            ? this._scrollView.get_hadjustment()
            : this._scrollView.get_hscroll_bar().adjustment;
        let [value] = adjustment.get_values();
        let [absItemX] = this._items[index].get_transformed_position();
        let [, posX] = this.transform_stage_point(absItemX, 0);
        let [containerWidth] = this.get_transformed_size();
        if (posX + this._items[index].get_width() > containerWidth)
            this._scrollToRight(index);
        else if (this._items[index].allocation.x1 - value < 0)
            this._scrollToLeft(index);
    }

    _scrollToItemVertically(index, animate = true) {
        const item = this._items[index];
        if (!item)
            return;

        const adjustment = this._scrollView.get_vadjustment
            ? this._scrollView.get_vadjustment()
            : this._scrollView.get_vscroll_bar().adjustment;
        const [value, lower_, upper, stepIncrement_, pageIncrement_, pageSize] = adjustment.get_values();
        const { y1, y2 } = item.allocation;
        // allocation is not valid before the first layout pass
        if (y2 <= y1)
            return;

        // keep the item out of the faded edge of the scroll view
        const [found, fadeOffset] = this._scrollView.get_theme_node().lookup_length('-st-vfade-offset', false);
        const margin = Math.min(found ? fadeOffset : GRID_FADE_OFFSET, Math.max(0, (pageSize - (y2 - y1)) / 2));

        let newValue = value;
        if (y1 - margin < value)
            newValue = Math.max(0, y1 - margin);
        else if (y2 + margin > value + pageSize)
            newValue = Math.min(upper - pageSize, y2 + margin - pageSize);

        if (newValue === value)
            return;

        if (!animate) {
            adjustment.set_value(newValue);
            return;
        }

        adjustment.ease(newValue, {
            progress_mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            duration: GRID_SCROLL_TIME,
        });
    }

    _removeWindow(window) {
        if (this.icons[0].window) {
            let index = this.icons.findIndex(icon =>
                icon.window === window
            );
            if (index === -1)
                return;

            this.icons.splice(index, 1);
            this.removeItem(index);
        } else {
            this.emit('item-removed', -1);
        }
    }

    // //////////////////////////////////////////////////////////

    _updateMouseControls(selectedIndex) {
        if (!this._wsp.mouseActive || !this._wsp._timeoutIds) // timeoutIds are missing if the popup belongs to the Tiling assistant
            return;

        // activate indicators only when mouse pointer is (probably) used to control the switcher
        if (this._updateNeeded) {
            this.icons.forEach(w => {
                if (w._closeButton)
                    w._closeButton.opacity = 0;

                if (w._aboveStickyIndicatorBox)
                    w._aboveStickyIndicatorBox.opacity = 0;

                if (w._hotkeyIndicator)
                    w._hotkeyIndicator.opacity = 255;
            });
        }

        if (selectedIndex === undefined)
            return;

        const item = this.icons[selectedIndex];
        if (!item)
            return;

        // workaround - only the second call of _isPointerOut() returns correct answer
        // this._wsp._isPointerOut();
        if (item.window /* && !this._wsp._isPointerOut() */) {
            if (!item._closeButton) {
                item._createCloseButton(item.window);
                this._updateNeeded = true;
                item._closeButton.connect('enter-event', () => {
                    item._closeButton.add_style_class_name('window-close-hover');
                });
                item._closeButton.connect('leave-event', () => {
                    item._closeButton.remove_style_class_name('window-close-hover');
                });
            }
            item._closeButton.opacity = 255;
        }

        if (!this._opt.INTERACTIVE_INDICATORS/* || this._wsp._isPointerOut()*/)
            return;

        if (item.window && !item._aboveStickyIndicatorBox) {
            item._aboveStickyIndicatorBox = item._getIndicatorBox();
            item._icon.add_child(item._aboveStickyIndicatorBox);
        }

        if (item._aboveStickyIndicatorBox) {
            item._aboveStickyIndicatorBox.opacity = 255;
            if  (item._hotkeyIndicator)
                item._hotkeyIndicator.opacity = 0;
        }

        if (item._aboveIcon && !item._aboveIcon.reactive) {
            item._aboveIcon.reactive = true;
            item._aboveIcon.opacity = 255;
            const canAbove =
                !((item.window.get_maximized && item.window.get_maximized() === Meta.MaximizeFlags.BOTH) || // GNOME <= 48
                (item.window.is_maximized && item.window.is_maximized())); // Since GNOME 49

            item._aboveIcon.connect('button-press-event', () => {
                if (canAbove)
                    this._wsp._toggleWinAbove();
                return Clutter.EVENT_STOP;
            });

            if (canAbove) {
                item._aboveIcon.connect('enter-event', () => {
                    item._aboveIcon.add_style_class_name('window-state-indicators-hover');
                });
                item._aboveIcon.connect('leave-event', () => {
                    item._aboveIcon.remove_style_class_name('window-state-indicators-hover');
                });
            }
        }

        if (item._stickyIcon && !item._stickyIcon.reactive) {
            item._stickyIcon.reactive = true;
            item._stickyIcon.opacity = 255;
            item._stickyIcon.connect('button-press-event', () => {
                this._wsp._toggleWinSticky();
                return Clutter.EVENT_STOP;
            });
            item._stickyIcon.connect('enter-event', () => {
                item._stickyIcon.add_style_class_name('window-state-indicators-hover');
            });
            item._stickyIcon.connect('leave-event', () => {
                item._stickyIcon.remove_style_class_name('window-state-indicators-hover');
            });
        }

        if (item.window && !item._menuIcon) {
            item._menuIcon = new St.Icon({
                style_class: 'window-state-indicators',
                icon_name: 'view-more-symbolic',
                icon_size: 14,
                y_expand: true,
                y_align: Clutter.ActorAlign.START,
            });
            item._menuIcon.add_style_class_name(this._opt.colorStyle.INDICATOR_OVERLAY);
            item._aboveStickyIndicatorBox.add_child(item._menuIcon);
            item._menuIcon.reactive = true;
            item._menuIcon.opacity = 255;
            item._menuIcon.connect('button-press-event', () => {
                this._wsp._openWindowMenu();
                return Clutter.EVENT_STOP;
            });
            item._menuIcon.connect('enter-event', () => {
                item._menuIcon.add_style_class_name('window-state-indicators-hover');
            });
            item._menuIcon.connect('leave-event', () => {
                item._menuIcon.remove_style_class_name('window-state-indicators-hover');
            });
        }

        if (item._appIcon && !item._appIcon.reactive) {
            item._appIcon.reactive = true;
            item._appIcon.connect('button-press-event', (actor, event) => {
                const button = event.get_button();
                if (button === Clutter.BUTTON_PRIMARY) {
                    this._wsp._toggleSingleAppMode();
                    return Clutter.EVENT_STOP;
                } else if (button === Clutter.BUTTON_MIDDLE) {
                    this._wsp._openNewWindow();
                    return Clutter.EVENT_STOP;
                } else if (button === Clutter.BUTTON_SECONDARY) {
                    this._wsp._toggleSwitcherMode();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            });

            item._appIcon.connect('enter-event', () => {
                item._appIcon.add_style_class_name(this._opt.colorStyle.INDICATOR_OVERLAY_HOVER);
            });
            item._appIcon.connect('leave-event', () => {
                item._appIcon.remove_style_class_name(this._opt.colorStyle.INDICATOR_OVERLAY_HOVER);
            });
        }

        if (item._wsIndicator && !item._wsIndicator.reactive) {
            const cws = global.workspaceManager.get_active_workspace();
            const ws = item.window.get_workspace();

            item._wsIndicator.reactive = true;
            item._wsIndicator.connect('button-press-event', (actor, event) => {
                const button = event.get_button();
                if (button === Clutter.BUTTON_PRIMARY) {
                    if (this._wsp._getSelectedTarget().get_workspace().index() !== global.workspaceManager.get_active_workspace_index())
                        this._wsp._actions.moveToCurrentWS();
                    return Clutter.EVENT_STOP;
                } else if (button === Clutter.BUTTON_MIDDLE) {
                    return Clutter.EVENT_PROPAGATE;
                } else if (button === Clutter.BUTTON_SECONDARY) {
                    if (ws === cws)
                        Main.overview.toggle();
                    else
                        Main.wm.actionMoveWorkspace(ws);

                    /* this._wsp._filterSwitched = true;
                    this._wsp._winFilterMode = FilterMode.WORKSPACE;
                    this._wsp._updateSwitcher();*/
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            });

            if (ws === cws)
                return;

            item._wsIndicator.connect('enter-event', () => {
                const ws = global.workspaceManager.get_active_workspace_index() + 1;
                const winWs = item.window.get_workspace().index() + 1;
                const monitor = item.window.get_monitor();
                const currentMonitor = global.display.get_current_monitor();
                const multiMonitor = global.display.get_n_monitors() - 1;
                item._wsIndicator.text = `${winWs}${multiMonitor ? `.${monitor.toString()}` : ''} → ${ws}${multiMonitor ? `.${currentMonitor.toString()}` : ''}`;
                // item._wsIndicator.add_style_class_name('ws-indicator-hover');
            });
            item._wsIndicator.connect('leave-event', () => {
                // item._wsIndicator.remove_style_class_name('ws-indicator-hover');
                item._wsIndicator.text = (item.window.get_workspace().index() + 1).toString();
            });
        }

        if (item._winCounterIndicator && !item._winCounterIndicator.reactive) {
            item._winCounterIndicator.reactive = true;
            item._winCounterIndicator.connect('button-press-event', (actor, event) => {
                const button = event.get_button();
                if (button === Clutter.BUTTON_PRIMARY) {
                    this._wsp._toggleSingleAppMode();
                    return Clutter.EVENT_STOP;
                } else if (button === Clutter.BUTTON_MIDDLE) {
                    return Clutter.EVENT_PROPAGATE;
                } else if (button === Clutter.BUTTON_SECONDARY) {
                    // inactive
                }
                return Clutter.EVENT_PROPAGATE;
            });

            item._winCounterIndicator.connect('enter-event', () => {
                item._winCounterIndicator.add_style_class_name(this._opt.colorStyle.RUNNING_COUNTER_HOVER);
            });
            item._winCounterIndicator.connect('leave-event', () => {
                item._winCounterIndicator.remove_style_class_name(this._opt.colorStyle.RUNNING_COUNTER_HOVER);
            });
        }

        item._mouseControlsSet = true;
        this._wsp._mouseHoveringItemIndex = selectedIndex;
    }
});
