// Network.framework is used only for local access decisions and path updates.
// No application traffic flows through this connection. Only the regular
// hostname-verified HTTPS probe can make a route eligible.
#import <AppKit/AppKit.h>
#import <Network/Network.h>
#include <stdbool.h>

// Called once for the main desktop router. Both observers live for the app's
// lifetime and the callback only signals the async monitor.
void kindred_watch_network(void (*changed)(void)) {
    static nw_path_monitor_t monitor;
    if (@available(macOS 10.14, *)) {
        monitor = nw_path_monitor_create();
        nw_path_monitor_set_update_handler(monitor, ^(nw_path_t path) {
            changed();
        });
        nw_path_monitor_set_queue(monitor, dispatch_queue_create("dev.kindred.network.path", DISPATCH_QUEUE_SERIAL));
        nw_path_monitor_start(monitor);
    }
    [NSWorkspace.sharedWorkspace.notificationCenter
        addObserverForName:NSWorkspaceDidWakeNotification object:nil queue:nil
        usingBlock:^(NSNotification *event) { changed(); }];
}

// Called on a blocking worker after an advertised LAN address fails. BSD
// EHOSTUNREACH alone cannot distinguish a route failure from Local Network
// privacy. Only report a denial when macOS identifies this specific reason.
bool kindred_local_network_denied(const char *ip, const char *port) {
    if (@available(macOS 15.0, *)) {
        nw_endpoint_t endpoint = nw_endpoint_create_host(ip, port);
        nw_parameters_t parameters = nw_parameters_create_secure_tcp(
            NW_PARAMETERS_DISABLE_PROTOCOL, NW_PARAMETERS_DEFAULT_CONFIGURATION);
        nw_connection_t connection = nw_connection_create(endpoint, parameters);
        if (!connection) return false;
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        nw_connection_set_queue(connection, dispatch_queue_create("dev.kindred.network.access", DISPATCH_QUEUE_SERIAL));
        nw_connection_set_state_changed_handler(connection, ^(nw_connection_state_t state, nw_error_t error) {
            if (state == nw_connection_state_waiting || state == nw_connection_state_failed ||
                state == nw_connection_state_ready) {
                dispatch_semaphore_signal(done);
            }
        });
        nw_connection_start(connection);
        dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 500 * NSEC_PER_MSEC));
        nw_path_t path = nw_connection_copy_current_path(connection);
        bool denied = path && nw_path_get_status(path) == nw_path_status_unsatisfied &&
            nw_path_get_unsatisfied_reason(path) == nw_path_unsatisfied_reason_local_network_denied;
        nw_connection_cancel(connection);
        return denied;
    }
    return false;
}
