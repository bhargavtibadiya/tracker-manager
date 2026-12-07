"""
macOS: run the script as a background (no Dock icon) process.

Why this exists
---------------
python.org / Homebrew / Xcode Pythons are framework builds: ``python3`` is a
small stub that re-launches the interpreter inside an embedded ``Python.app``
bundle.  As soon as the process touches AppKit / Quartz (pyautogui and pynput
both do) macOS registers it as a GUI application: a Python rocket icon appears
in the Dock and bounces as "launching" until the process checks in with a
run loop -- which a headless script never does.  When the script is spawned by
a GUI parent (Electron) the bounce can last a minute or two.

The fix is to mark the process as NSApplicationActivationPolicyProhibited
(never shows in the Dock, no menu bar) before anything else touches AppKit.
Event simulation (CGEvent) and global key listening still work.

The previous version of this code called ``objc_getClass('NSApplication')``
without loading AppKit first, so the class lookup returned nil and the call
silently did nothing.  AppKit is now loaded explicitly.

Must be imported before pyautogui / pynput (done in lib/__init__.py).
"""

import sys

NS_APPLICATION_ACTIVATION_POLICY_PROHIBITED = 2


def hide_dock_icon() -> bool:
    """Set the activation policy to Prohibited.  Returns True on success.

    No-op (returns False) on non-macOS platforms or if anything fails; the
    automation itself never depends on this.
    """
    if sys.platform != 'darwin':
        return False

    try:
        import ctypes

        # Registers the NSApplication class with the Objective-C runtime.
        ctypes.cdll.LoadLibrary('/System/Library/Frameworks/AppKit.framework/AppKit')
        objc = ctypes.cdll.LoadLibrary('/usr/lib/libobjc.dylib')

        objc.objc_getClass.restype = ctypes.c_void_p
        objc.objc_getClass.argtypes = [ctypes.c_char_p]
        objc.sel_registerName.restype = ctypes.c_void_p
        objc.sel_registerName.argtypes = [ctypes.c_char_p]

        ns_application = objc.objc_getClass(b'NSApplication')
        if not ns_application:
            return False

        objc_msg_send = ctypes.cast(objc.objc_msgSend, ctypes.c_void_p).value

        send_object = ctypes.CFUNCTYPE(
            ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
        )(objc_msg_send)
        send_set_policy = ctypes.CFUNCTYPE(
            ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_long,
        )(objc_msg_send)

        shared_app = send_object(
            ns_application, objc.sel_registerName(b'sharedApplication'),
        )
        if not shared_app:
            return False

        return bool(send_set_policy(
            shared_app,
            objc.sel_registerName(b'setActivationPolicy:'),
            NS_APPLICATION_ACTIVATION_POLICY_PROHIBITED,
        ))
    except Exception:
        return False
