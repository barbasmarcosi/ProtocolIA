/** Technology-neutral semantic IR. Wire format and constraints unchanged. */
export interface IrField {
    name: string;
    ownerManaged?: boolean;
    /** S26: "writes": the owner controls changes only; reads follow the read grant. */
    ownerScope?: "writes";
    /** GEN-5: besides the owner, a holder of `capability` may change or remove the row; with parentOwner "delete", the parent row's owner may remove it. */
    ownerOverride?: {
        capability: string;
        parentOwner?: "delete";
    };
    assignedReviewer?: true;
    readCapability?: string;
    type: "string" | "int32" | "utcDateTime" | "decimal" | "boolean" | "object" | "list";
    /** GEN-6: an embedded value (a plain model, not an entity): its properties in declared order.
     * Each property reuses this field shape restricted to string, int32, boolean or a nested object
     * (at most three levels deep, no defaults, no decorators). */
    shape?: Array<Omit<IrField, "unique">>;
    /** GEN-6: a list value: the item, its bounds and whether a repeated item is refused. */
    items?: {
        type: "string" | "int32";
        minLength?: number;
        maxLength?: number;
        pattern?: string;
        min?: number;
        max?: number;
        choices?: Array<{
            value: string;
            label: string;
        }>;
    };
    minItems?: number;
    maxItems?: number;
    distinctItems?: true;
    /** GEN-6: list items name rows of `target` by its unique `key`; kept in a link table, never copied. */
    referenceList?: {
        target: string;
        key: string;
        mode: "existing" | "create";
    };
    /** GEN-2: the @publicIdentity int32 is assigned by the database (identity column); never accepted from a client. */
    serverIdentity?: true;
    /** GEN-2: literal stored when a create omits the property (absence); explicit null is a different value. */
    default?: boolean | number | string;
    required: boolean;
    nullable: boolean;
    unique: boolean;
    min?: number;
    max?: number;
    /** Exact decimal semantic constraints; values never pass through JS Number. */
    decimal?: {
        precision: number;
        scale: number;
        min?: string;
        max?: string;
    };
    minLength?: number;
    maxLength?: number;
    /** Portable authoritative year-month pattern from standard TypeSpec. */
    pattern?: string;
    /** Source-declared TypeSpec string enum values and display labels; not arbitrary UI hints. */
    choices?: Array<{
        value: string;
        label: string;
    }>;
    /** A sibling enum and value that conditionally require this otherwise-optional field. */
    requiredWhen?: {
        field: string;
        equals: string;
    };
    forbidWhen?: {
        field: string;
        equals: string;
    };
    /** Portable strict chronological order after a required sibling. */
    afterField?: string;
    /** Strict ordering against a required sibling int32 or exact decimal; scales may differ. */
    greaterThanField?: string;
    reference?: {
        target: string;
        onDelete: "restrict";
    };
    initial?: string;
    /** Immutable, server-only string constant; checked in SQL and both HTTP adapters. */
    fixedInitial?: boolean;
    /** Database clock on insert; excluded from client create payload. */
    serverTimestamp?: true | "update";
    computedSum?: string[];
    /** Database-generated exact product of two required source decimals. */
    computedProduct?: [string, string];
    /** Exact decimal multiplication rounded at the output scale with an explicit mode. */
    computedRoundedProduct?: {
        left: string;
        right: string;
        mode: "half_up";
    };
    /** Total = round(price * quantity * (100 - discount)/100, scale). */
    computedDiscountedTotal?: {
        price: string;
        quantity: string;
        discount: string;
        mode: "half_up";
    };
    /** Display-only hints. Domain semantics and server validations remain authoritative. */
    uiLabel?: string;
    uiHelp?: string;
    uiControl?: "month" | "textarea" | "clockMinute" | "clockInclusiveEnd";
    /** Presentation-only grouping of editable inputs. */
    uiSection?: string;
    /** Sample text only; never persisted as a default. */
    uiPlaceholder?: string;
}
export interface IrEntity {
    /** S26: local account: login field, capabilities granted to its sessions, token scheme. */
    account?: {
        login: string;
        capabilities: string[];
        scheme: "Bearer" | "Token";
        identityMode?: "generated";
        /** GEN-1: stored role of each account and the grants of each role. */
        roles?: {
            field: string;
            initial: string;
            grants: Record<string, string[]>;
            bootstrap?: string;
        };
    };
    managedIdentity?: unknown;
    /** S28: persisted job requests for a reset, processed asynchronously. */
    deferred?: {
        operation: string;
        key: string;
        state: string;
        attempts: string;
        outcome: string;
        maxAttempts: number;
    };
    name: string;
    /** Compound business identity invariant enforced atomically by PostgreSQL. */
    uniqueTogether?: string[];
    /** PostgreSQL partial uniqueness for one declared terminal-intermediate state. */
    uniqueWhen?: {
        fields: string[];
        stateField: string;
        activeState: string;
    };
    /** Database-kept document revision; updates and deletes require a matching If-Match. */
    versioned?: true;
    /** Required reference to the versioned document whose revision every write of this row requires and bumps. */
    versionedBy?: string;
    /** Maximum committed rows in the entity or in each referenced scope. */
    maxCardinality?: {
        maximum: number;
        scope?: string;
    };
    /** Database-enforced pairwise disjoint half-open integer ranges in one partition. */
    nonOverlapping?: {
        partition: string[];
        start: string;
        endExclusive: string;
        group?: string;
        members?: string;
        absentMember?: string;
    };
    /** Identity-anchored tuple must match one referenced row. */
    referenceTogether?: {
        local: string[];
        target: string;
        remote: string[];
        mode?: "derive";
    };
    /** S26c: server-generated stable UUID and a mutable, source-derived route alias. */
    resourceAlias?: {
        field: string;
        source: string;
        mode?: "digestSuffix";
        ownerDenial?: "forbidden";
    };
    /** Optional ordered set of text labels accepted at resource creation. */
    resourceTags?: {
        name: string;
        maximum: number;
        maxLength: number;
    };
    /** Directional local-account membership on a stable resource. */
    resourceMembership?: {
        relation: string;
        member: string;
        count: string;
    };
    /** Authored append-only dependent text collection with server identity and clock. */
    resourceChildren?: {
        relation: string;
        single: string;
        many: string;
        identity: string;
        body: string;
        maxLength: number;
        created: string;
        updated: string;
        author: string;
    };
    publicIdentity: string;
    fields: IrField[];
    view?: string;
    recipientIdentity?: boolean;
    overdueAlert?: {
        dueField: string;
        stateField: string;
        terminalState: string;
        recipientField: string;
        channel: "inbox";
    };
}
export interface IrOperation {
    name: string;
    entity: string;
    method: string;
    path: string;
    /** Explicit managed role and relationship read descriptor; checked independently. */
    managedContextualRead?: unknown;
    managedContextualTransition?: unknown;
    managedContextualCreate?: unknown;
    managedContextualList?: unknown;
    managedTransactionLog?: unknown;
    managedContextualEdit?: unknown;
    managedContextualReassign?: unknown;
    managedContextualProfile?: unknown;
    managedContextualUpsert?: unknown;
    managedCatalog?: unknown;
    managedRecord?: unknown;
    /** GEN-3: declared transport form of an ordinary operation. The behaviour,
     *  its guards, authorization and error responses are unchanged; only the
     *  successful request/response wire differs from the canonical form.
     *  - page: page/size parameters and a renamed page envelope over the
     *    canonical limit/offset page (offset=(index-base)*size, stable order and
     *    one statement snapshot).
     *  - acknowledgment: a delete answering 200 with a constant literal body.
     *  A transition may also be declared PUT or PATCH (still without a body). */
    wire?: {
        page?: {
            index: string;
            size: string;
            base: 0 | 1;
            indexMax: number;
            sizeMin: number;
            sizeMax: number;
            sizeDefault: number;
            items: string;
            total: string;
            number?: string;
            sizeField?: string;
            pages?: string;
            first?: string;
            last?: string;
        };
        acknowledgment?: Record<string, string | number | boolean>;
        /** A PUT edit whose body requires every edited field (replacement of the
         *  declared field set, never of unnamed columns). */
        replacement?: true;
        /** The one path parameter of a plain read, edit, transition or delete,
         *  named otherwise than the public identity it is bound to (same type). */
        pathIdentity?: string;
        /** GEN-4: the first path parameter names the parent row through a required
         *  restrict reference ("field") of this entity, by the parent's identity or
         *  another unique field ("key"). Lists are scoped to it, keyed operations
         *  answer 404 for a row of another parent and a create takes the reference
         *  from the path; a missing parent answers 404. */
        parent?: {
            parameter: string;
            field: string;
            key: string;
        };
        /** F1: the verb an operation is served with when it differs from its
         *  canonical method (op.method), which is the behaviour every check and
         *  every target plans against (create: PUT; an edit: POST). */
        method?: "POST" | "PUT";
        /** F1: declared success status of a create (canonical 201). */
        success?: 200;
    };
    /** S26: body property holding the account password (never stored in the entity). */
    password?: string;
    /** GEN-1: declared password length bounds (code points); default 8..256. */
    passwordBounds?: {
        min: number;
        max: number;
    };
    /** Directional account relation and its explicitly published projection. */
    accountProjection?: {
        relation: string;
        lookup: string;
        fields: string[];
        membership: string;
        envelope: string;
    };
    /** S26: response field carrying a newly issued account token. */
    issueToken?: string;
    loginLookup?: {
        input: string;
        fields: string[];
    };
    tokenResponse?: {
        schemeField?: string;
    };
    /** GEN-1: a generated account's sign-up or current-account answer that is
     *  not the full profile plus token: a closed subset of profile fields (with
     *  or without a token) or a constant acknowledgment with no account data. */
    /** GEN-1: explicit availability answer of one unique key. */
    keyAvailability?: {
        response: string;
    };
    /** GEN-1: the fixed role an accountRole operation assigns. */
    assignRole?: string;
    accountReply?: {
        fields?: string[];
        acknowledgment?: Record<string, string | number | boolean>;
    };
    /** S25: answer with this GET operation of the same key. */
    respondWith?: string;
    /** Explicit, optional-subset edit of 2–8 scalar fields in one owned resource mutation. */
    editFields?: string[];
    /** S27: delimited text import/export. */
    textRecords?: {
        fields: {
            name: string;
            codec?: "hhmm" | "hhmmInclusiveEnd";
        }[];
        tailWhen?: {
            field: string;
            equals: string;
        };
        identityFrom?: string[];
        list?: string;
        skipped?: string;
        request?: string;
    };
    textExport?: {
        child: string;
        reference: string;
        fields: {
            path: string;
            codec?: "hhmm" | "hhmmInclusiveEnd";
        }[];
    }[];
    /** Request/response body wrapped in one named property. */
    requestEnvelope?: string;
    responseEnvelope?: string;
    behavior: {
        kind: "accountRole" | "accountDelete" | "keyAvailable" | "importRecords" | "exportRecords" | "relate" | "unrelate" | "login" | "managedProvision" | "managedLogout" | "managedPasswordChange" | "managedPasswordResetRequest" | "managedPasswordResetComplete" | "managedContextRead" | "managedContextTransition" | "managedContextCreate" | "managedContextList" | "managedTransactionLog" | "managedContextEdit" | "managedContextReassign" | "managedContextProfile" | "managedContextUpsert" | "managedCatalogCreate" | "managedCatalogView" | "managedCatalogList" | "managedCatalogEdit" | "managedCatalogDelete" | "managedRecordCreate" | "managedRecordView" | "managedRecordList" | "managedRecordEdit" | "managedRecordDelete" | "managedAdminView" | "managedAdminList" | "managedAdminUpdate" | "managedAdminDelete" | "currentAccount" | "updateAccount" | "accountProfile" | "accountRelate" | "accountUnrelate" | "resourceRelate" | "resourceUnrelate" | "resourceChildCreate" | "resourceChildList" | "resourceChildDelete" | "resourceTagList" | "resourceFeed" | "reset" | "view" | "selectOne" | "windowedDistinctAggregate" | "rankedTransaction" | "rankedCollectionTransaction" | "partitionedPendingJob" | "atomicCommand" | "atomicHistory" | "exactTablePreview" | "completedOrderDurationPage" | "placeGroupedDocument" | "groupedStockPage" | "receiveFrozenOrder" | "commitPricedDocument" | "lookupExactAdjustment" | "adjustExact" | "create" | "get" | "listPage" | "patchFields" | "patchTogether" | "atomicIncrement" | "atomicBatchIncrement" | "atomicRelatedDecrement" | "ownedCollectionDelete" | "ownedCollectionReplace" | "transition" | "reassignReference" | "queryPage" | "auditPage" | "inboxPage" | "ackNotification" | "sumRelated" | "sumDetails" | "reconcileExact" | "replaceDetails" | "delete" | "health";
        field?: string;
        input?: string;
        relatedEffect?: {
            targetRef: string;
            amountField: string;
            targetField: string;
            input: string;
            difference?: {
                compareField: string;
                suppliedField: string;
                resultField: string;
            };
        };
        batchIncrement?: {
            key: string;
            amount: string;
            maxRows: number;
            amountMax: number;
        };
        /** One row chosen in one snapshot by equality criteria, order with identity tie-break and position. */
        /** Document reset: child scopes removed and root constants assigned in one transaction. */
        reset?: {
            scopes: {
                child: string;
                reference: string;
            }[];
            assignments: {
                field: string;
                value: string;
            }[];
        };
        select?: {
            criteria: {
                parameter: string;
                field: string;
            }[];
            order: {
                field: string;
                direction: "asc" | "desc";
            };
            position: "first" | "last" | "lowerMedian" | "only";
            source?: "body";
        };
        /** Bounded window count; validated by the technology-neutral graph planner. */
        windowedDistinctAggregate?: {
            profile: "windowed-distinct-aggregate/v1";
            spec: unknown;
        };
        /** Closed candidate transaction descriptor, checked by its graph and wire binders. */
        spec?: unknown;
        alternatives?: {
            criteria: {
                parameter: string;
                field: string;
            }[];
            order: {
                field: string;
                direction: "asc" | "desc";
            };
            position: "first" | "last" | "lowerMedian" | "only";
            source?: "body";
        }[];
        from?: string;
        to?: string;
        groupedPlacement?: {
            enterprise: string;
            store: string;
            supplier: string;
            product: string;
            enrollment: string;
            stock: string;
            storeEnterprise: string;
            productSupplier: string;
            enrollmentEnterprise: string;
            enrollmentSupplier: string;
            stockStore: string;
            stockProduct: string;
            quantity: string;
            minimum: string;
            maximum: string;
            line: string;
            batch: string;
            orderStore: string;
            orderSupplier: string;
            orderedAt: string;
            lineParent: string;
            lineProduct: string;
            lineUnits: string;
            profile: "local-grouped-placement-v0";
        };
        atomicCommand?: {
            profile: "atomic-command-v1";
            spec: unknown;
        };
        exactTable?: {
            profile: "exact-table-v1";
            spec: unknown;
        };
        durationReport?: {
            profile: "local-completed-order-duration-v0";
            placement: string;
            receipt: string;
        };
        groupedStock?: {
            enterprise: string;
            store: string;
            stock: string;
            enterpriseRef: string;
            storeRef: string;
            group: string;
            quantity: string;
            profile: "grouped-stock-local-v0";
        };
        frozenReceipt?: {
            order: string;
            line: string;
            stock: string;
            scope: string;
            orderScope: string;
            stockScope: string;
            lineParent: string;
            lineProduct: string;
            stockProduct: string;
            lineQuantity: string;
            stockQuantity: string;
            state: string;
            receiptOrder: string;
            reviewedVersion: string;
            receivedAt: string;
            confirmation: string;
            profile: "local-frozen-v1";
        } | {
            order: string;
            line: string;
            stock: string;
            scope: string;
            orderScope: string;
            stockScope: string;
            lineParent: string;
            lineProduct: string;
            stockProduct: string;
            lineQuantity: string;
            stockQuantity: string;
            orderedAt: string;
            receiptOrder: string;
            receivedAt: string;
            confirmation: string;
            profile: "local-placed-v1";
        };
        pricedDocument?: {
            catalogEntity: string;
            childEntity: string;
            catalogScope: string;
            catalogUnits: string;
            catalogPrice: string;
            documentScope: string;
            tender: string;
            total: string;
            change: string;
            parentRef: string;
            catalogRef: string;
            lineUnits: string;
            linePrice: string;
            subtotal: string;
            rows: string;
            maxRows: 20;
            profile: "local-int32-v0" | "local-int32-scoped-v1" | "local-int32-normalized-v2";
            scopeEntity?: string;
            lookupField?: string;
            expectedPrice?: string;
        };
        reserve?: {
            stockEntity: string;
            availableField: string;
            referenceField: string;
            quantityField: string;
        };
        moveUnits?: {
            stockEntity: string;
            availableField: string;
            sourceField: string;
            targetField: string;
            quantityField: string;
        };
        moveBatch?: {
            stockEntity: string;
            availableField: string;
            legs: {
                sourceField: string;
                targetField: string;
                quantityField: string;
            }[];
        };
        createDetails?: {
            childEntity: string;
            parentField: string;
            rowsField: string;
            maxRows: number;
            versioned?: boolean;
            closeField?: string;
            closeState?: string;
            chargeAmountField?: string;
            chargeTotalField?: string;
        };
        detailSum?: {
            childEntity: string;
            parentField: string;
            quantityField: string;
        };
        reverseBatch?: {
            stockEntity: string;
            availableField: string;
            legs: {
                sourceField: string;
                targetField: string;
                quantityField: string;
            }[];
        };
        reverseUnits?: {
            stockEntity: string;
            availableField: string;
            sourceField: string;
            targetField: string;
            quantityField: string;
        };
        debitExact?: {
            stockEntity: string;
            availableField: string;
            referenceField: string;
            quantityField: string;
        };
        reverseExact?: {
            stockEntity: string;
            availableField: string;
            referenceField: string;
            quantityField: string;
        };
        relatedSum?: {
            childEntity: string;
            referenceField: string;
            quantityField: string;
            stateField: string;
            activeState: string;
        };
        reconcileExact?: {
            openingField: string;
            availableField: string;
            childEntity: string;
            referenceField: string;
            amountField: string;
            stateField: string;
            postedState: string;
            reversedState: string;
            chargeSource?: string;
            chargeSources?: string[];
            serverOnly?: boolean;
            lifecycle?: boolean;
            adjustmentPreview?: boolean;
            adjustmentJournal?: boolean;
        };
        release?: {
            stockEntity: string;
            availableField: string;
            referenceField: string;
            quantityField: string;
        };
        audit?: string[];
        filters?: {
            parameter: string;
            field: string;
            via?: string;
            operator: "eq" | "gte" | "lte" | "contains";
            type: IrField["type"];
            /** GEN-4: rows related to the named target row through a link entity
             *  ("field" is the target's key); on the path the target must exist. */
            link?: {
                entity: string;
                source: string;
                target: string;
            };
            path?: true;
        }[];
        sort?: {
            field: string;
            direction: "asc" | "desc";
        };
    };
    capability: string;
    /** Main task menu entry of the generated UI; presentation only. */
    uiTask?: {
        label: string;
        order: number;
        mode?: "startupWhenEmpty" | "saveFile";
    };
    uiPublication?: {
        brand: string;
        routes: string[];
        fields: string[];
        profileFields: string[];
        tokenStorage: string;
        debug: string;
        pageSize: number;
    };
    /** Strong If-Match revision required (versioned documents only). */
    precondition?: "ifMatch";
    request?: string;
    /** Explicit same-row HTTP projection; distinct from stored entity and SQL query. */
    responseMapping?: {
        envelope: string;
        fields: string[];
        root?: string;
        omitWhenNull?: string[];
        count?: string;
        sort?: {
            field: string;
            direction: "asc" | "desc";
        };
        filters?: {
            parameter: string;
            path: string;
            operator: "eq";
            minLength: number;
            maxLength: number;
        }[];
        related?: {
            name: string;
            reference: string;
            fields: string[];
            principalField?: string;
        };
        collection?: {
            name: string;
            child: string;
            reference: string;
            fields: string[];
        };
        collections?: {
            name: string;
            child: string;
            reference: string;
            fields: string[];
            order: {
                field: string;
                direction: "asc" | "desc";
            };
            mode?: "all";
            requiredRead?: string;
            relatedReads?: string[];
        }[];
        nested?: {
            name: string;
            child: string;
            reference: string;
            fields: string[];
            order: {
                field: string;
                direction: "asc" | "desc";
            };
            position: "first" | "last";
            aggregates?: {
                name: string;
                function: "count" | "countDistinct" | "sum" | "sumDistinct";
                child: string;
                reference: string;
                field?: string;
                requiredReads?: string[];
            }[];
            collections?: {
                name: string;
                child: string;
                reference: string;
                fields: string[];
                order: {
                    field: string;
                    direction: "asc" | "desc";
                };
                mode?: "all";
                requiredRead?: string;
                relatedReads?: string[];
            }[];
            requiredRead?: string;
            relatedReads?: string[];
        }[];
        aggregates?: {
            name: string;
            function: "count" | "countDistinct" | "sum" | "sumDistinct";
            child: string;
            reference: string;
            field?: string;
            requiredReads?: string[];
        }[];
        through?: {
            name: string;
            link: string;
            sourceReference: string;
            targetReference: string;
            fields: string[];
            mode?: "scalar" | "scalarAll";
        };
        countRelation?: {
            name: string;
            link: string;
            sourceReference: string;
            targetReference: string;
        };
        principalMembership?: {
            name: string;
            issuer: string;
        };
    };
    /** Effective direct CREATE int32 refinements relative to persisted fields. */
    createIntegerBounds?: {
        field: string;
        min: number;
        max: number;
    }[];
    /**
     * S27c: external error bodies. Each declared error response whose body is one
     * object property holding a map of string arrays is answered exactly as
     * `{"<envelope>":{"<field>":["<message>"]}}` with the declared status; the
     * runtime never invents another error shape for these operations.
     */
    errorBodies?: {
        status: number;
        envelope: string;
        messages?: {
            key: string;
            message: string;
            code?: string;
        }[];
        cause?: "unauthenticated" | "forbidden" | "owner" | "missing" | "validation" | "conflict";
        fields?: {
            name: string;
            role?: "status" | "reason" | "message" | "path" | "timestamp" | "issues";
            value?: string | number | boolean;
        }[];
    }[];
    emptyToNull?: string[];
    statuses: number[];
}
export interface IrDocument {
    irVersion: "vnext-a0.1";
    namespace: string;
    entities: IrEntity[];
    operations: IrOperation[];
}
