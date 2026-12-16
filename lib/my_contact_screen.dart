import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:nerdster_common/labeler.dart';
import 'package:oneofus_common/jsonish.dart';
import 'package:url_launcher/url_launcher.dart';

import 'contact_service.dart';
import 'crypto_shield_button.dart';
import 'export_keys_button.dart';
import 'models/contact_statement.dart';
import 'settings_state.dart';
import 'sign_in_state.dart';
import 'techs.dart';
import 'visibility_picker.dart';

/// Rep-invariant: data comes from the initial load (preloaded by the contacts screen).
/// Saves apply optimistically — local state updates immediately without re-fetching.
/// No reload occurs unless the user explicitly triggers one at the contacts-screen level,
/// which re-opens this sheet with fresh preloaded data.
class MyContactSheet extends StatefulWidget {
  final List<String> monikers;
  final Labeler? labeler;
  final ValueNotifier<bool>? isLoading;
  final TrustContact preloaded;

  /// The card of a key that this one replaces, offered while there's no card.
  final ContactData? suggestedCard;
  final void Function(ContactData)? onContactSaved;
  const MyContactSheet({super.key, required this.preloaded, this.suggestedCard, this.monikers = const [], this.labeler, this.isLoading, this.onContactSaved});

  @override
  State<MyContactSheet> createState() => _MyContactSheetState();
}

class _MyContactSheetState extends State<MyContactSheet> {
  ContactData? _contact;
  Json? _rawStatement;
  bool _editing = false;

  late TextEditingController _nameCtrl;
  late TextEditingController _notesCtrl;
  List<_EditableEntry> _editEntries = [];
  int _nextEntryId = 0;
  bool _saving = false;
  String? _saveError;
  bool _deleting = false;
  late String _strictness;

  @override
  void initState() {
    super.initState();
    _nameCtrl = TextEditingController();
    _notesCtrl = TextEditingController();
    _strictness = settingsState.defaultStrictness;
    _contact = widget.preloaded.contact;
    _rawStatement = widget.preloaded.rawStatement;
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  void _startEdit() => _edit(_contact, settingsState.defaultStrictness);

  void _edit(ContactData? from, String strictness) {
    _nameCtrl.text = from?.name ?? '';
    _notesCtrl.text = from?.notes ?? '';
    _nextEntryId = 0;
    _editEntries = (from?.entries ?? [])
        .map((e) => _EditableEntry(_nextEntryId++, e))
        .toList();
    _strictness = strictness;
    setState(() { _editing = true; _saveError = null; });
  }

  void _cancelEdit() => setState(() { _editing = false; _saveError = null; });

  Future<void> _save() async {
    widget.isLoading?.value = true;
    setState(() { _saving = true; _saveError = null; });
    try {
      final contact = ContactData(
        name: _nameCtrl.text.trim(),
        notes: _notesCtrl.text.trim().isEmpty ? null : _notesCtrl.text.trim(),
        entries: _editEntries.map((e) => e.entry).where((e) => e.value.isNotEmpty).toList(),
        defaultStrictness: _strictness,
      );
      await setMyContact(contact);
      settingsState.updateDefaultStrictness(_strictness);
      widget.onContactSaved?.call(contact);
      if (mounted) setState(() { _contact = contact; _editing = false; _saving = false; });
    } catch (e, st) {
      debugPrint('MyContactSheet save error: $e\n$st');
      if (mounted) setState(() { _saveError = e.toString(); _saving = false; });
    } finally {
      widget.isLoading?.value = false;
    }
  }

  Future<void> _confirmDelete() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Delete account?'),
        content: const Text('This will permanently delete your contact card and settings from the server.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    widget.isLoading?.value = true;
    setState(() => _deleting = true);
    try {
      await deleteAccount();
      settingsState.reset();
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      debugPrint('deleteAccount error: $e');
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Delete failed: $e')));
    } finally {
      widget.isLoading?.value = false;
      if (mounted) setState(() => _deleting = false);
    }
  }

  Future<void> _addEntry() async {
    final tech = await showDialog<String>(
      context: context,
      builder: (_) => const _TechPickerDialog(),
    );
    if (tech != null && tech.isNotEmpty) {
      setState(() => _editEntries.add(_EditableEntry(_nextEntryId++, ContactEntry(tech: tech, value: ''))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final titleStyle = Theme.of(context).textTheme.titleLarge!;
    const padding = EdgeInsets.fromLTRB(16, 16, 16, 24);

    if (_editing) {
      // The on-screen keyboard covers the bottom of the sheet, and a modal bottom sheet
      // is anchored under it. Without both of these the name field, the Save button, and
      // whatever the user was typing sit behind the keyboard, unreachable -- the
      // Expanded/SingleChildScrollView below only scrolls the entries, not the sheet.
      // Worst inside the 600px demo iframe on hablotengo.com/home.html, where 0.82 of the
      // viewport barely clears the keyboard to begin with.
      final double screenHeight = MediaQuery.sizeOf(context).height;
      final double keyboard = MediaQuery.viewInsetsOf(context).bottom;
      final double sheetHeight = math.max(
        0,
        math.min(screenHeight * 0.82, screenHeight - keyboard - padding.vertical),
      );

      return SafeArea(
        child: Padding(
          padding: padding.copyWith(bottom: padding.bottom + keyboard),
          child: SizedBox(
            height: sheetHeight,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Inline-editable name
                TextField(
                  controller: _nameCtrl,
                  style: titleStyle,
                  decoration: InputDecoration(
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(vertical: 4),
                    hintText: 'Name',
                    hintStyle: TextStyle(color: Colors.grey.shade400),
                    border: const UnderlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 6),
                // Inline-editable notes
                TextField(
                  controller: _notesCtrl,
                  maxLines: null,
                  decoration: InputDecoration(
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(vertical: 4),
                    hintText: 'Notes',
                    hintStyle: TextStyle(color: Colors.grey.shade400),
                    border: const UnderlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Text('Entries', style: Theme.of(context).textTheme.titleSmall),
                    const Spacer(),
                    const VisibilityHelpButton(),
                  ],
                ),
                if (_saveError != null)
                  Text(_saveError!, style: const TextStyle(color: Colors.red, fontSize: 12)),
                Expanded(
                  child: SingleChildScrollView(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        ReorderableListView(
                          shrinkWrap: true,
                          physics: const NeverScrollableScrollPhysics(),
                          buildDefaultDragHandles: false,
                          onReorder: (oldIndex, newIndex) {
                            setState(() {
                              if (newIndex > oldIndex) newIndex--;
                              final item = _editEntries.removeAt(oldIndex);
                              _editEntries.insert(newIndex, item);
                            });
                          },
                          children: [
                            for (int i = 0; i < _editEntries.length; i++)
                              _EditEntryRow(
                                key: ValueKey(_editEntries[i].id),
                                index: i,
                                entry: _editEntries[i].entry,
                                onChanged: (e) => setState(() =>
                                    _editEntries[i] = _EditableEntry(_editEntries[i].id, e)),
                                onDelete: () => setState(() => _editEntries.removeAt(i)),
                              ),
                          ],
                        ),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton.icon(
                            onPressed: _addEntry,
                            icon: const Icon(Icons.add, size: 16),
                            label: const Text('Add entry'),
                            style: TextButton.styleFrom(padding: EdgeInsets.zero),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const Divider(),
                const SizedBox(height: 4),
                Row(
                  children: [
                    Text('Default visibility', style: Theme.of(context).textTheme.titleSmall),
                    const SizedBox(width: 6),
                    const VisibilityHelpButton(),
                  ],
                ),
                const SizedBox(height: 8),
                VisibilityPicker(
                  value: _strictness,
                  onChanged: (v) => setState(() => _strictness = v),
                ),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    TextButton(onPressed: _saving ? null : _cancelEdit, child: const Text('Cancel')),
                    const SizedBox(width: 4),
                    ElevatedButton(onPressed: _saving ? null : _save, child: const Text('Save')),
                  ],
                ),
              ],
            ),
          ),
        ),
      );
    }

    // View mode
    return SafeArea(
      child: SingleChildScrollView(
        padding: padding,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(_contact?.name ?? '', style: titleStyle),
                      if (widget.monikers.isNotEmpty)
                        Text(widget.monikers.join(', '),
                            style: const TextStyle(fontSize: 13, color: Colors.grey)),
                    ],
                  ),
                ),
                if (signInState.hasDelegate)
                  IconButton(
                    icon: const Icon(Icons.edit_outlined),
                    tooltip: 'Edit',
                    onPressed: _startEdit,
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(),
                  ),
              ],
            ),
            if (_contact == null) ...[
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 16),
                child: Text('No contact card yet.', style: TextStyle(color: Colors.red)),
              ),
              if (widget.suggestedCard case final old? when signInState.hasDelegate) ...[
                const Text('The key that you replaced has a card. You can save it as your own.'),
                const SizedBox(height: 8),
                ElevatedButton(
                  onPressed: () => _edit(old, old.defaultStrictness),
                  child: const Text('Use my old card'),
                ),
              ],
            ] else ...[
              if (_contact!.notes != null) ...[
                const SizedBox(height: 6),
                Text(_contact!.notes!),
              ],
              if (_contact!.entries.isNotEmpty) ...[
                const SizedBox(height: 12),
                ..._contact!.entries.map((e) => ContactEntryViewRow(entry: e)),
              ],
              if (settingsState.showCrypto && _rawStatement != null) ...[
                const SizedBox(height: 8),
                Row(
                  children: [
                    if (widget.labeler != null)
                      CryptoShieldButton(statement: _rawStatement, labeler: widget.labeler!),
                    ExportKeysButton(rawStatement: _rawStatement!),
                  ],
                ),
              ],
              if (signInState.hasDelegate) ...[
                const SizedBox(height: 8),
                const Divider(),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: _deleting
                      ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.delete_forever, color: Colors.red),
                  title: const Text('Delete my data', style: TextStyle(color: Colors.red)),
                  onTap: _deleting ? null : _confirmDelete,
                ),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------

class _EditableEntry {
  final int id;
  final ContactEntry entry;
  const _EditableEntry(this.id, this.entry);
}

// ---------------------------------------------------------------------------

class ContactEntryViewRow extends StatelessWidget {
  final ContactEntry entry;
  const ContactEntryViewRow({super.key, required this.entry});

  @override
  Widget build(BuildContext context) {
    final uri = entryUri(entry.tech, entry.value);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          SizedBox(
            width: 96,
            child: Text(
              techLabel(entry.tech),
              style: const TextStyle(fontSize: 13, color: Colors.grey, fontWeight: FontWeight.w500),
            ),
          ),
          Expanded(
            child: uri != null
                ? GestureDetector(
                    onTap: () => launchUrl(uri, mode: LaunchMode.externalApplication),
                    child: Text(
                      entry.value,
                      style: const TextStyle(fontSize: 14, color: Colors.blue, decoration: TextDecoration.underline),
                    ),
                  )
                : SelectableText(entry.value, style: const TextStyle(fontSize: 14)),
          ),
          if (entry.preferred) const Icon(Icons.star, size: 14, color: Colors.amber),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------

class _TechPickerDialog extends StatefulWidget {
  const _TechPickerDialog();

  @override
  State<_TechPickerDialog> createState() => _TechPickerDialogState();
}

class _TechPickerDialogState extends State<_TechPickerDialog> {
  final _ctrl = TextEditingController();

  @override
  void dispose() { _ctrl.dispose(); super.dispose(); }

  void _submitTyped() {
    final v = _ctrl.text.trim();
    if (v.isEmpty) return;
    // Typing "LinkedIn" must store 'linkedin', or it won't link.
    final known = techGroups.expand((g) => g.techs).where(
        (t) => t.key == v.toLowerCase() || t.label.toLowerCase() == v.toLowerCase());
    Navigator.pop(context, known.isEmpty ? v : known.first.key);
  }

  @override
  Widget build(BuildContext context) {
    final q = _ctrl.text.trim().toLowerCase();
    final groups = [
      for (final g in techGroups)
        (g.title, g.techs.where((t) => q.isEmpty || t.label.toLowerCase().contains(q) || t.key.contains(q)).toList()),
    ].where((g) => g.$2.isNotEmpty).toList();
    return AlertDialog(
      title: const Text('Add entry'),
      content: SizedBox(
        width: 420,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: _ctrl,
              autofocus: true,
              decoration: const InputDecoration(
                labelText: 'Search, or type a custom type',
                prefixIcon: Icon(Icons.search, size: 18),
                isDense: true,
              ),
              onChanged: (_) => setState(() {}),
              onSubmitted: (_) => _submitTyped(),
            ),
            const SizedBox(height: 8),
            Flexible(
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (final (title, techs) in groups) ...[
                      Padding(
                        padding: const EdgeInsets.only(top: 10, bottom: 4),
                        child: Text(title, style: Theme.of(context).textTheme.labelLarge?.copyWith(color: Colors.grey.shade700)),
                      ),
                      Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        children: techs
                            .map((t) => ActionChip(
                                  label: Text(t.label),
                                  visualDensity: VisualDensity.compact,
                                  onPressed: () => Navigator.pop(context, t.key),
                                ))
                            .toList(),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
        ElevatedButton(onPressed: _submitTyped, child: const Text('Add')),
      ],
    );
  }
}

// ---------------------------------------------------------------------------

class _EditEntryRow extends StatefulWidget {
  final int index;
  final ContactEntry entry;
  final ValueChanged<ContactEntry> onChanged;
  final VoidCallback onDelete;

  const _EditEntryRow({
    super.key,
    required this.index,
    required this.entry,
    required this.onChanged,
    required this.onDelete,
  });

  @override
  State<_EditEntryRow> createState() => _EditEntryRowState();
}

class _EditEntryRowState extends State<_EditEntryRow> {
  late TextEditingController _valueCtrl;
  @override
  void initState() {
    super.initState();
    _valueCtrl = TextEditingController(text: widget.entry.value);
  }

  @override
  void dispose() {
    _valueCtrl.dispose();
    super.dispose();
  }

  void _notify({bool? preferred, String? visibility}) {
    widget.onChanged(widget.entry.copyWith(
      value: _valueCtrl.text.trim(),
      preferred: preferred,
      visibility: visibility,
    ));
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          // Tech label is the drag handle
          ReorderableDragStartListener(
            index: widget.index,
            child: MouseRegion(
              cursor: SystemMouseCursors.grab,
              child: SizedBox(
                width: 68,
                child: Text(
                  techLabel(widget.entry.tech),
                  style: const TextStyle(
                      fontSize: 13, color: Colors.grey, fontWeight: FontWeight.w500),
                ),
              ),
            ),
          ),
          const SizedBox(width: 6),
          Expanded(
            // Named after the entry it belongs to. The row's only visible text
            // is the tech label, which is a drag handle, so without this the
            // field is an anonymous box and the only way to find it is its width.
            child: Semantics(
              // container: true, or this makes no node of its own -- the
              // TextField's own semantics win and the label is simply lost.
              container: true,
              textField: true,
              label: '${widget.entry.tech} value',
              child: TextField(
                controller: _valueCtrl,
                decoration: InputDecoration(
                  isDense: true,
                  contentPadding: const EdgeInsets.symmetric(vertical: 6, horizontal: 4),
                  hintText: techFor(widget.entry.tech)?.hint,
                  hintStyle: TextStyle(fontSize: 13, color: Colors.grey.shade400),
                ),
                style: const TextStyle(fontSize: 13),
                onChanged: (_) => _notify(),
              ),
            ),
          ),
          const SizedBox(width: 6),
          Semantics(
            button: true,
            selected: widget.entry.preferred,
            excludeSemantics: true,
            label: 'Preferred ${widget.entry.tech}',
            child: GestureDetector(
              onTap: () => _notify(preferred: !widget.entry.preferred),
              child: Icon(
                widget.entry.preferred ? Icons.star : Icons.star_border,
                size: 18,
                color: widget.entry.preferred ? Colors.amber : Colors.grey,
              ),
            ),
          ),
          const SizedBox(width: 6),
          VisibilityPicker(
            showLabels: false,
            forField: widget.entry.tech,
            value: widget.entry.visibility,
            onChanged: (v) => _notify(visibility: v),
          ),
          const SizedBox(width: 6),
          Semantics(
            button: true,
            excludeSemantics: true,
            label: 'Delete ${widget.entry.tech}',
            child: GestureDetector(
              onTap: widget.onDelete,
              child: const Icon(Icons.close, size: 16, color: Colors.grey),
            ),
          ),
        ],
      ),
    );
  }
}
