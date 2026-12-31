// Debian 13 Cog 0.18.4 forwards Linux BTN_* codes on press and zero on
// release. WPE expects 1/2/3 on both edges. Normalize only raw events.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <linux/input-event-codes.h>
#include <wpe/wpe.h>

void wpe_view_backend_dispatch_pointer_event(struct wpe_view_backend *view,
                                             struct wpe_input_pointer_event *event)
{
    static void (*dispatch)(struct wpe_view_backend *, struct wpe_input_pointer_event *);
    static unsigned pressed;
    if (!dispatch)
        dispatch = dlsym(RTLD_NEXT, "wpe_view_backend_dispatch_pointer_event");

    struct wpe_input_pointer_event fixed = *event;
    switch (event->button) {
    case BTN_LEFT:   fixed.button = 1; break;
    case BTN_MIDDLE: fixed.button = 2; break;
    case BTN_RIGHT:  fixed.button = 3; break;
    default: break;
    }
    if (event->type == wpe_input_pointer_event_type_button) {
        if (event->state)
            pressed = fixed.button != event->button ? fixed.button : 0;
        else {
            if (!fixed.button)
                fixed.button = pressed;
            pressed = 0;
        }
    }
    if (pressed)
        fixed.modifiers |= wpe_input_pointer_modifier_button1 << (pressed - 1);
    dispatch(view, &fixed);
}
