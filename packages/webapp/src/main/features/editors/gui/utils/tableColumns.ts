import { generatedClassParts } from '../diagram-helpers';
import { columnsOfClass } from '../guiGeneration';
import type { TableColumn } from '../guiGeneration';

/**
 * The columns a table shows for a class by default: its attributes, then a lookup for each related class. Each column
 * carries the signature of its class element, so a later "Generate GUI from classes" can tell what the class changed.
 */
export const defaultTableColumns = (classId: string): TableColumn[] => columnsOfClass(generatedClassParts(classId));
